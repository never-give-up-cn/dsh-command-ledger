import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

const STATE_VERSION = 1;
const MAX_COMMAND_CHARS = 200000;
const REQUEST_HEADER = 'x-command-ledger-request';

const COMMAND_TOOLS = new Map([
  ['pwsh', (args) => args?.command],
  ['bash', (args) => args?.command],
  ['terminal_send', (args) => args?.text],
]);

/** Cross-reload slot so an abandoned backfill loop stops when the plugin reloads. */
const SLOT_KEY = Symbol.for('dsh.command-ledger.slot');
const slot = globalThis[SLOT_KEY] ?? (globalThis[SLOT_KEY] = { current: null });

function parseJson(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function dataRoot() {
  const home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh');
  return path.join(home, 'command-ledger');
}

function sessionFile(dir, sessionId) {
  return path.join(dir, `${Buffer.from(String(sessionId), 'utf8').toString('base64url')}.jsonl`);
}

/** Reads an optional service without requiring it in `inject`. */
function optional(ctx, name) {
  try {
    if (typeof ctx.get !== 'function') return undefined;
    return ctx.get(name, false) ?? undefined;
  } catch {
    return undefined;
  }
}

function sameOrigin(req) {
  const host = req.headers.host;
  if (!host) return false;
  const origin = req.headers.origin;
  if (origin !== undefined) {
    let originHost;
    try {
      originHost = new URL(origin).host;
    } catch {
      return false;
    }
    if (originHost !== host) return false;
  }
  return req.headers[REQUEST_HEADER] === '1';
}

function sendJson(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'content-length': Buffer.byteLength(body),
  });
  res.end(body);
}

function entryFromEvent(session, event) {
  if (!event || event.type !== 'tool/call') return null;
  const extract = COMMAND_TOOLS.get(event.data?.name);
  if (!extract) return null;
  const args = parseJson(event.data.arguments);
  const raw = extract(args);
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const command = raw.length > MAX_COMMAND_CHARS ? raw.slice(0, MAX_COMMAND_CHARS) : raw;
  return {
    id: `${session.id}:${event.seq}`,
    seq: Number(event.seq),
    sessionId: String(session.id),
    time: Number(event.time) || Date.now(),
    tool: String(event.data.name),
    command,
    commandTruncated: raw.length > MAX_COMMAND_CHARS,
    cwd: typeof args?.workdir === 'string' ? args.workdir : (session.header?.cwd ?? null),
    description: typeof args?.description === 'string' ? args.description : null,
    turn: event.data.turn,
    step: event.data.step,
  };
}

export function apply(ctx) {
  const root = dataRoot();
  const sessionsDir = path.join(root, 'sessions');
  const logger = ctx.logger('dsh-command-ledger');
  try {
    fs.mkdirSync(sessionsDir, { recursive: true });
  } catch (error) {
    logger.error('cannot create %s: %s', sessionsDir, String(error));
  }

  const entries = new Map();
  const seen = new Set();
  const titles = new Map();
  const haystacks = new Map();
  /** Bytes each ledger file should hold; a larger file has duplicate or partial lines. */
  const expectedBytes = new Map();
  const scanned = loadScanned();
  const backfill = {
    running: false,
    done: false,
    sessions: 0,
    scanned: 0,
    commands: 0,
    skipped: 0,
    error: null,
    startedAt: null,
    finishedAt: null,
  };
  let lastEntryAt = 0;
  let lastWriteAt = 0;
  let lastTitleRefresh = 0;
  let scannedDirty = false;
  const token = {};
  slot.current = token;
  const stopped = () => slot.current !== token;

  function scannedFile() {
    return path.join(root, 'scanned.json');
  }

  function loadScanned() {
    try {
      const value = parseJson(fs.readFileSync(scannedFile(), 'utf8'));
      return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    } catch {
      return {};
    }
  }

  function saveScanned() {
    if (!scannedDirty) return;
    scannedDirty = false;
    try {
      fs.writeFileSync(scannedFile(), JSON.stringify(scanned), 'utf8');
    } catch (error) {
      scannedDirty = true;
      logger.warn('cannot save scan watermark: %s', String(error));
    }
  }

  /** Lists every stored Session log with its id and modification time. */
  function sessionLogFiles() {
    const base = path.join(process.env.DSH_HOME || path.join(os.homedir(), '.dsh'), 'sessions');
    const found = [];
    let workspaces = [];
    try {
      workspaces = fs.readdirSync(base, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
    } catch {
      return found;
    }
    for (const workspace of workspaces) {
      const workspaceDir = path.join(base, workspace);
      let sessions = [];
      try {
        sessions = fs.readdirSync(workspaceDir, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
      } catch {
        continue;
      }
      for (const session of sessions) {
        const sessionDir = path.join(workspaceDir, session);
        let files = [];
        try {
          files = fs.readdirSync(sessionDir);
        } catch {
          continue;
        }
        const file = files.find((name) => /^session\..*\.jsonl(\.zstd)?$/.test(name));
        if (!file) continue;
        const full = path.join(sessionDir, file);
        let mtimeMs = null;
        try {
          mtimeMs = fs.statSync(full).mtimeMs;
        } catch {
          mtimeMs = null;
        }
        found.push({ id: session.replace(/^session-/, ''), file: full, mtimeMs });
      }
    }
    return found;
  }

  /** Reads one Session log and returns its header and its shell command entries. */
  function readLogFile(file) {
    const raw = fs.readFileSync(file);
    const text = file.endsWith('.zstd') ? zlib.zstdDecompressSync(raw).toString('utf8') : raw.toString('utf8');
    let header = null;
    const collected = [];
    for (const line of text.split('\n')) {
      if (!line || !line.trim()) continue;
      if (!header) {
        const value = parseJson(line);
        if (value && value.type === 'session') header = value;
        continue;
      }
      if (!line.includes('"tool/call"')) continue;
      const value = parseJson(line);
      if (!value || value.type !== 'tool/call') continue;
      collected.push(value);
    }
    return { header, events: collected };
  }

  function loadExisting() {
    let names = [];
    try {
      names = fs.readdirSync(sessionsDir);
    } catch {
      return;
    }
    for (const name of names) {
      if (!name.endsWith('.jsonl')) continue;
      const file = path.join(sessionsDir, name);
      let text = '';
      try {
        text = fs.readFileSync(file, 'utf8');
      } catch {
        continue;
      }
      try {
        lastWriteAt = Math.max(lastWriteAt, fs.statSync(file).mtimeMs);
      } catch {
        // The write time is presentation-only.
      }
      const collected = [];
      let dirty = false;
      for (const line of text.split('\n')) {
        if (!line.trim()) continue;
        const entry = parseJson(line);
        if (!entry || typeof entry.sessionId !== 'string' || typeof entry.seq !== 'number') {
          dirty = true;
          continue;
        }
        if (typeof entry.command !== 'string') {
          dirty = true;
          continue;
        }
        const key = `${entry.sessionId}:${entry.seq}`;
        if (seen.has(key)) {
          dirty = true;
          continue;
        }
        seen.add(key);
        haystacks.set(key, `${entry.command}\n${entry.description || ''}`.toLowerCase());
        let list = entries.get(entry.sessionId);
        if (!list) {
          list = [];
          entries.set(entry.sessionId, list);
        }
        list.push(entry);
        collected.push(entry);
        lastEntryAt = Math.max(lastEntryAt, Number(entry.time) || 0);
      }
      // A crash between two appends, or two plugin instances writing at once, can leave a
      // repeated or partial line; rewrite the file so the stored history stays one line per command.
      if (dirty) {
        try {
          const body = collected.map((entry) => JSON.stringify(entry)).join('\n');
          fs.writeFileSync(file, body ? `${body}\n` : '', 'utf8');
        } catch (error) {
          logger.warn('cannot compact %s: %s', name, String(error));
        }
      }
      expectedBytes.set(name, collected.reduce((sum, entry) => sum + Buffer.byteLength(JSON.stringify(entry)) + 1, 0));
    }
    for (const list of entries.values()) list.sort((a, b) => a.seq - b.seq);
  }

  /** Rewrites a ledger file that grew past the bytes its unique commands account for. */
  function compactFile(name) {
    const file = path.join(sessionsDir, name);
    const list = entries.get(Buffer.from(name.slice(0, -6), 'base64url').toString('utf8'));
    if (!list) return;
    const expected = expectedBytes.get(name) ?? 0;
    let size = 0;
    try {
      size = fs.statSync(file).size;
    } catch {
      return;
    }
    if (size <= expected * 1.2 + 64) return;
    try {
      const body = list.map((entry) => JSON.stringify(entry)).join('\n');
      fs.writeFileSync(file, body ? `${body}\n` : '', 'utf8');
      expectedBytes.set(name, Buffer.byteLength(body) + (body ? 1 : 0));
    } catch (error) {
      logger.warn('cannot compact %s: %s', name, String(error));
    }
  }

  function appendEntry(session, event) {
    const entry = entryFromEvent(session, event);
    if (!entry) return false;
    if (seen.has(entry.id)) return false;
    seen.add(entry.id);
    haystacks.set(entry.id, `${entry.command}\n${entry.description || ''}`.toLowerCase());
    let list = entries.get(entry.sessionId);
    if (!list) {
      list = [];
      entries.set(entry.sessionId, list);
    }
    let index = list.length;
    while (index > 0 && list[index - 1].seq > entry.seq) index -= 1;
    list.splice(index, 0, entry);
    lastEntryAt = Math.max(lastEntryAt, entry.time);
    lastWriteAt = Date.now();
    try {
      const line = `${JSON.stringify(entry)}\n`;
      const name = path.basename(sessionFile(sessionsDir, entry.sessionId));
      fs.appendFileSync(path.join(sessionsDir, name), line, 'utf8');
      expectedBytes.set(name, (expectedBytes.get(name) ?? 0) + Buffer.byteLength(line));
    } catch (error) {
      logger.warn('cannot append command record: %s', String(error));
    }
    return true;
  }

  async function refreshTitles(force = false) {
    if (!force && Date.now() - lastTitleRefresh < 10000) return;
    lastTitleRefresh = Date.now();
    const query = optional(ctx, 'sessionQuery');
    if (!query || typeof query.readTitleSnapshots !== 'function') return;
    // Unknown titles are read first in bounded batches, so a panel that polls every two seconds
    // does not re-read the whole title corpus. A small window of the most recently active
    // conversations is re-read as well, so a renamed conversation stops showing its old title.
    const ids = [];
    for (const sessionId of entries.keys()) {
      if (titles.has(sessionId)) continue;
      ids.push(sessionId);
      if (ids.length >= 60) break;
    }
    if (ids.length < 60) {
      const recent = [...entries.entries()]
        .sort((a, b) => (b[1][b[1].length - 1]?.time || 0) - (a[1][a[1].length - 1]?.time || 0))
        .slice(0, 12)
        .map(([sessionId]) => sessionId);
      for (const sessionId of recent) {
        if (!ids.includes(sessionId)) ids.push(sessionId);
      }
    }
    if (!ids.length) return;
    try {
      const snapshots = await query.readTitleSnapshots(ids);
      for (const snapshot of snapshots) {
        if (!snapshot || snapshot.status !== 'fulfilled') continue;
        const title = snapshot.value?.title?.title;
        if (typeof title === 'string' && title.trim()) titles.set(snapshot.sessionId, title.trim());
        else titles.set(snapshot.sessionId, '');
      }
    } catch {
      // Titles are presentation-only; command capture must keep working without them.
    }
  }

  function titleFor(sessionId) {
    const title = titles.get(sessionId);
    if (title) return title;
    const list = entries.get(sessionId) || [];
    const cwd = list.find((entry) => typeof entry.cwd === 'string' && entry.cwd)?.cwd;
    if (cwd) {
      const base = path.basename(cwd);
      if (base) return base;
    }
    return `Session ${String(sessionId).replace(/^session-/, '').slice(0, 8)}`;
  }

  function groupView() {
    const groups = [];
    for (const [sessionId, list] of entries) {
      if (!list.length) continue;
      const tools = {};
      let firstAt = Infinity;
      let lastAt = 0;
      let cwd = null;
      for (const entry of list) {
        tools[entry.tool] = (tools[entry.tool] || 0) + 1;
        firstAt = Math.min(firstAt, entry.time);
        lastAt = Math.max(lastAt, entry.time);
        if (!cwd && entry.cwd) cwd = entry.cwd;
      }
      groups.push({
        sessionId,
        title: titleFor(sessionId),
        count: list.length,
        firstAt: Number.isFinite(firstAt) ? firstAt : 0,
        lastAt,
        cwd,
        tools,
      });
    }
    groups.sort((a, b) => b.lastAt - a.lastAt || a.title.localeCompare(b.title));
    return groups;
  }

  function sessionView(sessionId, sinceSeq) {
    const list = entries.get(sessionId);
    if (!list) return null;
    const from = Number.isFinite(sinceSeq) && sinceSeq > 0 ? sinceSeq : 0;
    let cursor = 0;
    for (const entry of list) if (entry.seq > cursor) cursor = entry.seq;
    return {
      sessionId,
      title: titleFor(sessionId),
      count: list.length,
      cursor,
      entries: from > 0 ? list.filter((entry) => entry.seq > from) : list,
    };
  }

  function searchView(query, limit) {
    const needle = query.trim().toLowerCase();
    if (!needle) return { results: [], total: 0, truncated: false };
    const matches = [];
    // Newest conversation first, so a capped result set still shows the most recent matches
    // instead of whichever conversations the Map happened to iterate first.
    const ordered = [...entries.entries()].sort((a, b) => {
      const left = a[1][a[1].length - 1]?.time || 0;
      const right = b[1][b[1].length - 1]?.time || 0;
      return right - left;
    });
    for (const [sessionId, list] of ordered) {
      for (const entry of list) {
        const haystack = haystacks.get(entry.id) || '';
        if (!haystack.includes(needle)) continue;
        matches.push({ sessionId, title: titleFor(sessionId), entry });
      }
    }
    matches.sort((a, b) => b.entry.time - a.entry.time);
    return { results: matches.slice(0, limit), total: matches.length, truncated: matches.length > limit };
  }

  async function backfillHistory() {
    if (backfill.running || backfill.done) return;
    backfill.running = true;
    backfill.startedAt = Date.now();
    backfill.error = null;
    const logs = sessionLogFiles();
    try {
      backfill.sessions = logs.length;
      for (let index = 0; index < logs.length; index += 1) {
        if (stopped()) break;
        const log = logs[index];
        const mark = scanned[log.id];
        // An unchanged log file still holds exactly the events the watermark covers.
        if (mark && typeof mark === 'object' && log.mtimeMs !== null && mark.logMtimeMs === log.mtimeMs) {
          backfill.scanned += 1;
          backfill.skipped += 1;
          continue;
        }
        let parsed;
        try {
          parsed = readLogFile(log.file);
        } catch {
          continue;
        }
        const header = parsed.header || {};
        const sessionId = header.id || log.id;
        let maxSeq = 0;
        for (const event of parsed.events) {
          if (Number(event.seq) > maxSeq) maxSeq = Number(event.seq);
          if (appendEntry({ id: sessionId, header }, event)) backfill.commands += 1;
        }
        scanned[log.id] = { seq: maxSeq, logMtimeMs: log.mtimeMs };
        scannedDirty = true;
        backfill.scanned += 1;
        if (index % 25 === 0) {
          saveScanned();
          await new Promise((resolve) => setTimeout(resolve, 0));
        }
      }
      saveScanned();
      await refreshTitles(true);
    } catch (error) {
      backfill.error = error instanceof Error ? error.message : String(error);
      saveScanned();
    } finally {
      backfill.running = false;
      backfill.done = true;
      backfill.finishedAt = Date.now();
    }
  }

  loadExisting();

  ctx.effect(() => () => {
    if (slot.current === token) slot.current = null;
  });

  ctx.on('session/event', (session, event) => {
    if (event?.type === 'tool/call') appendEntry(session, event);
  });

  const webServer = optional(ctx, 'webServer');
  if (webServer) {
    ctx.effect(() => webServer.register({
      kind: 'prefix',
      path: '/command-ledger',
      auth: 'anonymous',
      handler: async (req, res) => {
        const url = new URL(req.url || '/', 'http://localhost');
        if (!url.pathname.startsWith('/command-ledger/api/')) {
          res.writeHead(404);
          res.end();
          return;
        }
        if (!sameOrigin(req)) {
          sendJson(res, 403, { error: 'Same-origin command-ledger request required' });
          return;
        }
        try {
          if (url.pathname === '/command-ledger/api/state') {
            await refreshTitles();
            const groups = groupView();
            sendJson(res, 200, {
              version: STATE_VERSION,
              generatedAt: Date.now(),
              totalCommands: groups.reduce((sum, group) => sum + group.count, 0),
              totalSessions: groups.length,
              lastEntryAt,
              lastWriteAt,
              groups,
              backfill: { ...backfill },
            });
            return;
          }
          if (url.pathname === '/command-ledger/api/session') {
            const sessionId = url.searchParams.get('sessionId');
            if (!sessionId) {
              sendJson(res, 400, { error: 'sessionId is required' });
              return;
            }
            const view = sessionView(sessionId, Number(url.searchParams.get('sinceSeq')) || 0);
            if (!view) {
              sendJson(res, 404, { error: 'Session not found' });
              return;
            }
            sendJson(res, 200, { version: STATE_VERSION, generatedAt: Date.now(), ...view });
            return;
          }
          if (url.pathname === '/command-ledger/api/search') {
            const query = url.searchParams.get('q') || '';
            const requested = Number(url.searchParams.get('limit')) || 200;
            const limit = Math.min(Math.max(requested, 1), 1000);
            await refreshTitles();
            sendJson(res, 200, { query, limit, ...searchView(query, limit) });
            return;
          }
          sendJson(res, 404, { error: 'Unknown operation' });
        } catch (error) {
          sendJson(res, 500, { error: error instanceof Error ? error.message : String(error) });
        }
      },
    }));
  }

  ctx.effect(() => {
    const timer = setTimeout(() => {
      void backfillHistory();
    }, 800);
    return () => clearTimeout(timer);
  });

  ctx.effect(() => {
    const timer = setInterval(() => {
      void refreshTitles();
    }, 15000);
    return () => clearInterval(timer);
  });

  // A second writer, such as an older plugin instance still finishing its own scan, can leave
  // repeated lines behind; fold them away without waiting for the next restart.
  ctx.effect(() => {
    const timer = setInterval(() => {
      let names = [];
      try {
        names = fs.readdirSync(sessionsDir);
      } catch {
        return;
      }
      for (const name of names) {
        if (name.endsWith('.jsonl')) compactFile(name);
      }
    }, 60000);
    return () => clearInterval(timer);
  });
}
