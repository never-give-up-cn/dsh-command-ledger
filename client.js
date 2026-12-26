window.__ModuleLoader__.load({
  id: '@local/dsh-command-ledger',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } = React;

    const NS = 'dshCommandLedger';
    const PANEL_ID = 'command-ledger';
    const API = '/command-ledger/api';
    const POLL_MS = 2000;
    const HIGHLIGHT_MS = 3000;
    const SEARCH_MIN = 2;

    const zh = {
      sidebarLabel: '命令记录',
      title: '全部命令记录',
      subtitle: '所有对话中执行的命令，按对话分类，按时间顺序实时保存。',
      liveOn: '实时保存',
      liveOff: '已暂停',
      liveStale: '刷新失败',
      pause: '暂停',
      resume: '继续',
      refresh: '刷新',
      totalCommands: '命令',
      totalSessions: '对话',
      latestCommand: '最近命令',
      searchPlaceholder: '搜索命令或对话…',
      searchHint: '输入至少 2 个字符搜索全部命令。',
      searching: '搜索中…',
      noResults: '没有匹配的命令。',
      emptyTitle: '还没有记录到命令',
      emptyBody: '在对话中执行一条命令，它会立即出现在这里。',
      loading: '加载中…',
      backfillRunning: '正在整理已有对话…（{processed}/{total}）',
      backfillDone: '历史整理完成，共补录 {count} 条命令。',
      backfillError: '历史整理失败',
      commands: '条命令',
      copy: '复制',
      copied: '已复制',
      pressCopy: '已选中，按 Ctrl+C',
      cwd: '工作目录',
      truncated: '命令已截断到 200,000 个字符。',
      toolPwsh: 'PowerShell',
      toolBash: 'Bash',
      toolTerminal: '终端',
      toolUnknown: '命令',
      searchResults: '搜索结果',
      clearSearch: '清除',
      allConversations: '全部对话',
      errorPrefix: '无法加载命令记录：',
      staleTitle: '暂时无法刷新，下面显示的是上一次成功获取的数据。',
      retry: '重试',
      sortNewest: '改为最新在前',
      sortOldest: '改为最早在前',
      newestFirst: '最新在前',
      oldestFirst: '最早在前',
      openConversation: '打开对话',
      openFailed: '无法打开这个对话：{error}',
      resultCount: '条结果',
      resultCapped: '共 {total} 条，仅显示前 {shown} 条。',
      newCommands: '新增 {count} 条',
    };

    const en = {
      sidebarLabel: 'Command ledger',
      title: 'All commands',
      subtitle: 'Every shell command run in your conversations, grouped by conversation and saved in real time.',
      liveOn: 'Live',
      liveOff: 'Paused',
      liveStale: 'Refresh failed',
      pause: 'Pause',
      resume: 'Resume',
      refresh: 'Refresh',
      totalCommands: 'Commands',
      totalSessions: 'Conversations',
      latestCommand: 'Latest command',
      searchPlaceholder: 'Search commands or conversations…',
      searchHint: 'Type at least 2 characters to search all commands.',
      searching: 'Searching…',
      noResults: 'No matching commands.',
      emptyTitle: 'No commands recorded yet',
      emptyBody: 'Run a shell command in a conversation. It will appear here as soon as it starts.',
      loading: 'Loading…',
      backfillRunning: 'Indexing existing conversations… ({processed}/{total})',
      backfillDone: 'History indexed; {count} commands added.',
      backfillError: 'History indexing failed',
      commands: 'commands',
      copy: 'Copy',
      copied: 'Copied',
      pressCopy: 'Selected — press Ctrl+C',
      cwd: 'Working directory',
      truncated: 'Command truncated at 200,000 characters.',
      toolPwsh: 'PowerShell',
      toolBash: 'Bash',
      toolTerminal: 'Terminal',
      toolUnknown: 'Command',
      searchResults: 'Search results',
      clearSearch: 'Clear',
      allConversations: 'All conversations',
      errorPrefix: 'Could not load command ledger: ',
      staleTitle: 'Refreshing failed; showing the last successful data.',
      retry: 'Retry',
      sortNewest: 'Switch to newest first',
      sortOldest: 'Switch to oldest first',
      newestFirst: 'Newest first',
      oldestFirst: 'Oldest first',
      openConversation: 'Open conversation',
      openFailed: 'Could not open this conversation: {error}',
      resultCount: 'results',
      resultCapped: 'Showing the first {shown} of {total}.',
      newCommands: '{count} new',
    };

    function Icon({ size = 20 }) {
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.8,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': true,
      }, [
        h('rect', { key: 'box', x: 3, y: 4, width: 18, height: 16, rx: 3 }),
        h('path', { key: 'prompt', d: 'M7 9l2.5 2.5L7 14' }),
        h('path', { key: 'line', d: 'M12 15h5' }),
        h('path', { key: 'dot1', d: 'M7 17h1.5' }),
      ]);
    }

    function formatTime(value) {
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return '';
      return date.toLocaleString([], {
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
    }

    function formatRange(first, last) {
      if (!first || !last) return '';
      const start = new Date(first);
      const end = new Date(last);
      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return '';
      if (start.toDateString() === end.toDateString()) {
        return `${start.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} – ${end.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
      }
      return `${start.toLocaleDateString([], { month: '2-digit', day: '2-digit' })} – ${end.toLocaleDateString([], { month: '2-digit', day: '2-digit' })}`;
    }

    function toolLabel(t, tool) {
      if (tool === 'pwsh') return t('toolPwsh');
      if (tool === 'bash') return t('toolBash');
      if (tool === 'terminal_send') return t('toolTerminal');
      return t('toolUnknown');
    }

    function toolClass(tool) {
      if (tool === 'pwsh') return 'pwsh';
      if (tool === 'bash') return 'bash';
      return 'terminal';
    }

    function entryKey(entry) {
      return `${entry.sessionId}:${entry.seq}`;
    }

    function toolBreakdown(t, tools) {
      return Object.keys(tools || {})
        .sort((a, b) => (tools[b] || 0) - (tools[a] || 0))
        .map((tool) => `${toolLabel(t, tool)} ${tools[tool]}`)
        .join(' · ');
    }

    /** A command block that only takes a tab stop when it actually scrolls. */
    function CommandBlock({ text }) {
      const ref = useRef(null);
      const [scrollable, setScrollable] = useState(false);
      useLayoutEffect(() => {
        const node = ref.current;
        if (!node) return undefined;
        const measure = () => setScrollable(node.scrollHeight > node.clientHeight + 1);
        measure();
        if (typeof ResizeObserver !== 'function') return undefined;
        const observer = new ResizeObserver(measure);
        observer.observe(node);
        return () => observer.disconnect();
      }, [text]);
      return h('pre', {
        ref,
        className: 'cl-command',
        tabIndex: scrollable ? 0 : undefined,
      }, text);
    }

    function Panel({ t, openSession }) {
      const [state, setState] = useState(null);
      const [selectedId, setSelectedId] = useState(null);
      const [entries, setEntries] = useState([]);
      const [sessionTitle, setSessionTitle] = useState('');
      const [query, setQuery] = useState('');
      const [search, setSearch] = useState(null);
      const [searching, setSearching] = useState(false);
      const [autoRefresh, setAutoRefresh] = useState(true);
      const [loading, setLoading] = useState(true);
      const [error, setError] = useState(null);
      const [entriesError, setEntriesError] = useState(null);
      const [searchError, setSearchError] = useState(null);
      const [openError, setOpenError] = useState(null);
      const [copiedId, setCopiedId] = useState(null);
      const [newIds, setNewIds] = useState(() => new Set());
      const [deltas, setDeltas] = useState(() => ({}));
      const [sortAsc, setSortAsc] = useState(true);
      const [backfillNotice, setBackfillNotice] = useState(null);

      const stateRequest = useRef(0);
      const entriesRequest = useRef(0);
      const searchRequest = useRef(0);
      const knownIds = useRef(new Set());
      const cursor = useRef(0);
      const newTimer = useRef(null);
      const copyTimer = useRef(null);
      const noticeTimer = useRef(null);
      const counts = useRef({});
      const noticedBackfill = useRef(null);
      const deltaTimer = useRef(null);

      const fetchJson = useCallback(async (path, signal) => {
        const response = await fetch(path, {
          cache: 'no-store',
          signal,
          headers: { 'x-command-ledger-request': '1' },
        });
        const text = await response.text();
        let value = null;
        try {
          value = text ? JSON.parse(text) : null;
        } catch {
          value = null;
        }
        if (!response.ok) throw new Error(value?.error || `HTTP ${response.status}`);
        return value;
      }, []);

      const loadState = useCallback(async (signal) => {
        const request = ++stateRequest.current;
        try {
          const value = await fetchJson(`${API}/state`, signal);
          if (request !== stateRequest.current) return;
          setState(value);
          setError(null);
          setLoading(false);
          const next = {};
          for (const group of value.groups || []) next[group.sessionId] = group.count;
          const changed = {};
          let any = false;
          for (const id of Object.keys(next)) {
            const before = counts.current[id];
            if (before === undefined) continue;
            if (next[id] > before) {
              changed[id] = next[id] - before;
              any = true;
            }
          }
          counts.current = next;
          if (any) setDeltas((current) => ({ ...current, ...changed }));
          if (any) {
            if (deltaTimer.current) clearTimeout(deltaTimer.current);
            deltaTimer.current = setTimeout(() => setDeltas({}), 10000);
          }
          if (value.backfill && value.backfill.done && value.backfill.commands > 0) {
            // Announce each completed indexing run once, not on every poll.
            if (noticedBackfill.current !== value.backfill.finishedAt) {
              noticedBackfill.current = value.backfill.finishedAt;
              setBackfillNotice(value.backfill.commands);
              if (noticeTimer.current) clearTimeout(noticeTimer.current);
              noticeTimer.current = setTimeout(() => setBackfillNotice(null), 8000);
            }
          }
        } catch (err) {
          if (err?.name === 'AbortError') return;
          if (request === stateRequest.current) {
            setError(err.message);
            setLoading(false);
          }
        }
      }, [fetchJson]);

      const loadEntries = useCallback(async (sessionId, signal, reset) => {
        if (!sessionId) {
          setEntries([]);
          setSessionTitle('');
          cursor.current = 0;
          return;
        }
        const request = ++entriesRequest.current;
        const since = reset ? 0 : cursor.current;
        const suffix = since > 0 ? `&sinceSeq=${since}` : '';
        try {
          const value = await fetchJson(`${API}/session?sessionId=${encodeURIComponent(sessionId)}${suffix}`, signal);
          if (request !== entriesRequest.current) return;
          const incoming = value.entries || [];
          if (reset) {
            knownIds.current = new Set(incoming.map(entryKey));
            setEntries(incoming);
          } else if (incoming.length) {
            const fresh = new Set();
            for (const entry of incoming) {
              const key = entryKey(entry);
              if (knownIds.current.has(key)) continue;
              knownIds.current.add(key);
              fresh.add(key);
            }
            if (fresh.size) {
              setNewIds(fresh);
              if (newTimer.current) clearTimeout(newTimer.current);
              newTimer.current = setTimeout(() => setNewIds(new Set()), HIGHLIGHT_MS);
            }
            setEntries((current) => {
              const merged = [...current, ...incoming];
              merged.sort((a, b) => a.seq - b.seq);
              return merged;
            });
          }
          cursor.current = typeof value.cursor === 'number' ? value.cursor : since;
          setSessionTitle(value.title || '');
          setEntriesError(null);
        } catch (err) {
          if (err?.name === 'AbortError') return;
          if (request === entriesRequest.current) setEntriesError(err.message);
        }
      }, [fetchJson]);

      const loadSearch = useCallback(async (text, signal) => {
        const trimmed = text.trim();
        if (trimmed.length < SEARCH_MIN) {
          setSearch(null);
          setSearching(false);
          setSearchError(null);
          return;
        }
        const request = ++searchRequest.current;
        setSearching(true);
        try {
          const value = await fetchJson(`${API}/search?q=${encodeURIComponent(trimmed)}&limit=200`, signal);
          if (request !== searchRequest.current) return;
          setSearch(value);
          setSearchError(null);
          setSearching(false);
        } catch (err) {
          if (err?.name === 'AbortError') return;
          if (request === searchRequest.current) {
            setSearchError(err.message);
            setSearching(false);
          }
        }
      }, [fetchJson]);

      useEffect(() => {
        const controller = new AbortController();
        void loadState(controller.signal);
        return () => controller.abort();
      }, [loadState]);

      useEffect(() => {
        if (!selectedId) return undefined;
        const controller = new AbortController();
        cursor.current = 0;
        knownIds.current = new Set();
        setEntries([]);
        setEntriesError(null);
        void loadEntries(selectedId, controller.signal, true);
        return () => controller.abort();
      }, [selectedId, loadEntries]);

      useEffect(() => {
        if (!autoRefresh) return undefined;
        const controller = new AbortController();
        const timer = setInterval(() => {
          void loadState(controller.signal);
          if (selectedId) void loadEntries(selectedId, controller.signal, false);
        }, POLL_MS);
        return () => {
          clearInterval(timer);
          controller.abort();
        };
      }, [autoRefresh, loadState, loadEntries, selectedId]);

      useEffect(() => {
        const text = query.trim();
        if (text.length < SEARCH_MIN) {
          setSearch(null);
          setSearching(false);
          setSearchError(null);
          return undefined;
        }
        const controller = new AbortController();
        setSearch(null);
        setSearching(true);
        const timer = setTimeout(() => {
          void loadSearch(text, controller.signal);
        }, 300);
        return () => {
          clearTimeout(timer);
          controller.abort();
        };
      }, [query, loadSearch]);

      useEffect(() => {
        if (!state?.groups?.length) return;
        if (!selectedId || !state.groups.some((group) => group.sessionId === selectedId)) {
          setSelectedId(state.groups[0].sessionId);
        }
      }, [state, selectedId]);

      useEffect(() => () => {
        if (newTimer.current) clearTimeout(newTimer.current);
        if (copyTimer.current) clearTimeout(copyTimer.current);
        if (noticeTimer.current) clearTimeout(noticeTimer.current);
        if (deltaTimer.current) clearTimeout(deltaTimer.current);
      }, []);

      const copy = useCallback(async (entry, event) => {
        const key = entryKey(entry);
        let copied = false;
        try {
          if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(entry.command);
            copied = true;
          }
        } catch {
          copied = false;
        }
        if (!copied) {
          // Without the clipboard API, select the command in place so the reader can copy it
          // with the keyboard instead of writing a helper node into the document body.
          const article = event?.currentTarget?.closest?.('article');
          const pre = article?.querySelector?.('pre');
          if (pre) {
            const range = document.createRange();
            range.selectNodeContents(pre);
            const selection = window.getSelection();
            selection.removeAllRanges();
            selection.addRange(range);
          }
        }
        setCopiedId(copied ? key : `selected:${key}`);
        if (copyTimer.current) clearTimeout(copyTimer.current);
        copyTimer.current = setTimeout(() => setCopiedId(null), 1600);
      }, []);

      const open = useCallback((sessionId) => {
        setOpenError(null);
        try {
          if (!openSession) throw new Error('unavailable');
          openSession(sessionId);
        } catch (err) {
          setOpenError(err instanceof Error ? err.message : String(err));
        }
      }, [openSession]);

      const selectedGroup = useMemo(() => {
        if (!state?.groups) return null;
        return state.groups.find((group) => group.sessionId === selectedId) || null;
      }, [state, selectedId]);

      const visibleEntries = useMemo(() => {
        const list = [...entries];
        list.sort((a, b) => (sortAsc ? a.seq - b.seq : b.seq - a.seq));
        return list;
      }, [entries, sortAsc]);

      const trimmedQuery = query.trim();
      const searchingNow = trimmedQuery.length >= SEARCH_MIN;
      const searchResults = search?.results || [];
      const totalCommands = state?.totalCommands ?? 0;
      const totalSessions = state?.totalSessions ?? 0;
      const lastEntryAt = state?.lastEntryAt ?? 0;
      const detailTitle = selectedGroup?.title || sessionTitle || '';
      const detailCwd = selectedGroup?.cwd || entries.find((entry) => entry.cwd)?.cwd || '';
      const backfill = state?.backfill;
      const status = !autoRefresh ? 'paused' : error ? 'stale' : 'live';

      const retry = useCallback(() => {
        void loadState();
        if (selectedId) void loadEntries(selectedId, undefined, true);
      }, [loadState, loadEntries, selectedId]);

      return h('div', { className: 'cl-page' }, [
        h('style', { key: 'style' }, CSS),
        h('header', { key: 'head', className: 'cl-head' }, [
          h('div', { key: 'heading' }, [
            h('h1', { className: 'cl-title' }, t('title')),
            h('p', { className: 'cl-subtitle' }, t('subtitle')),
          ]),
          h('div', { key: 'actions', className: 'cl-head-actions' }, [
            h('span', {
              key: 'live',
              className: `cl-live is-${status}`,
              'aria-live': 'polite',
            }, [
              h('i', { key: 'dot' }),
              status === 'live' ? t('liveOn') : status === 'stale' ? t('liveStale') : t('liveOff'),
            ]),
            h('button', {
              key: 'toggle',
              type: 'button',
              className: 'cl-button',
              onClick: () => setAutoRefresh((value) => !value),
            }, autoRefresh ? t('pause') : t('resume')),
            h('button', { key: 'refresh', type: 'button', className: 'cl-button', onClick: retry }, t('refresh')),
          ]),
        ]),
        h('div', { key: 'stats', className: 'cl-stats' }, [
          h('div', { key: 'commands', className: 'cl-stat' }, [
            h('span', { key: 'label', className: 'cl-stat-label' }, t('totalCommands')),
            h('span', { key: 'value', className: 'cl-stat-value' }, String(totalCommands)),
          ]),
          h('div', { key: 'sessions', className: 'cl-stat' }, [
            h('span', { key: 'label', className: 'cl-stat-label' }, t('totalSessions')),
            h('span', { key: 'value', className: 'cl-stat-value' }, String(totalSessions)),
          ]),
          h('div', { key: 'latest', className: 'cl-stat' }, [
            h('span', { key: 'label', className: 'cl-stat-label' }, t('latestCommand')),
            h('span', { key: 'value', className: 'cl-stat-value is-time' }, lastEntryAt ? formatTime(lastEntryAt) : '—'),
          ]),
        ]),
        h('div', { key: 'toolbar', className: 'cl-toolbar' }, [
          h('label', { key: 'search', className: 'cl-search' }, [
            h('svg', {
              key: 'icon',
              width: 15,
              height: 15,
              viewBox: '0 0 24 24',
              fill: 'none',
              stroke: 'currentColor',
              strokeWidth: 1.8,
              strokeLinecap: 'round',
              'aria-hidden': true,
            }, h('path', { d: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zm5 3l4 4' })),
            h('input', {
              key: 'input',
              type: 'search',
              value: query,
              placeholder: t('searchPlaceholder'),
              onChange: (event) => setQuery(event.target.value),
              'aria-label': t('searchPlaceholder'),
            }),
            query ? h('button', {
              key: 'clear',
              type: 'button',
              className: 'cl-icon-button',
              onClick: () => setQuery(''),
              title: t('clearSearch'),
              'aria-label': t('clearSearch'),
            }, '×') : null,
          ]),
          h('button', {
            key: 'sort',
            type: 'button',
            className: 'cl-button',
            onClick: () => setSortAsc((value) => !value),
            title: sortAsc ? t('sortNewest') : t('sortOldest'),
            'aria-label': sortAsc ? t('sortNewest') : t('sortOldest'),
          }, sortAsc ? t('oldestFirst') : t('newestFirst')),
        ]),
        backfill?.running ? h('div', {
          key: 'backfill',
          className: 'cl-banner',
          'aria-live': 'polite',
        }, backfill.sessions > 0
          ? t('backfillRunning', {
            processed: String(backfill.scanned ?? 0),
            total: String(backfill.sessions),
          })
          : t('loading')) : null,
        backfillNotice !== null && !backfill?.running ? h('div', {
          key: 'backfill-done',
          className: 'cl-banner is-ok',
          'aria-live': 'polite',
        }, t('backfillDone', { count: String(backfillNotice) })) : null,
        backfill?.error && !backfill.running ? h('div', {
          key: 'backfill-error',
          className: 'cl-banner is-warn',
        }, `${t('backfillError')}: ${backfill.error}`) : null,
        error && state ? h('div', { key: 'stale', className: 'cl-banner is-warn', role: 'status' }, [
          h('span', { key: 'text' }, t('staleTitle')),
          h('button', { key: 'retry', type: 'button', className: 'cl-button', onClick: retry }, t('retry')),
        ]) : null,
        error && !state ? h('div', { key: 'error', className: 'cl-error' }, [
          h('span', { key: 'text' }, `${t('errorPrefix')}${error}`),
          h('button', { key: 'retry', type: 'button', className: 'cl-button', onClick: retry }, t('retry')),
        ]) : null,
        loading && !state ? h('div', { key: 'loading', className: 'cl-loading' }, t('loading')) : null,
        state ? h('div', { key: 'body', className: 'cl-body' }, [
          h('aside', { key: 'groups', className: 'cl-groups', 'aria-label': t('allConversations') }, [
            h('div', { key: 'head', className: 'cl-groups-head' }, t('allConversations')),
            state.groups.length ? state.groups.map((group) => {
              const delta = deltas[group.sessionId];
              return h('button', {
                key: group.sessionId,
                type: 'button',
                className: `cl-group ${group.sessionId === selectedId ? 'is-selected' : ''}`,
                'aria-current': group.sessionId === selectedId ? 'true' : undefined,
                onClick: () => {
                  setSelectedId(group.sessionId);
                  setQuery('');
                  setDeltas((current) => {
                    if (!current[group.sessionId]) return current;
                    const updated = { ...current };
                    delete updated[group.sessionId];
                    return updated;
                  });
                },
              }, [
                h('span', { key: 'title', className: 'cl-group-title' }, group.title),
                h('span', { key: 'meta', className: 'cl-group-meta' }, [
                  h('span', { key: 'count' }, `${group.count} ${t('commands')}`),
                  h('span', { key: 'range' }, formatRange(group.firstAt, group.lastAt)),
                ]),
                h('span', { key: 'tools', className: 'cl-group-tools' }, toolBreakdown(t, group.tools)),
                delta ? h('span', { key: 'delta', className: 'cl-delta' }, t('newCommands', { count: String(delta) })) : null,
              ]);
            }) : h('div', { key: 'empty-groups', className: 'cl-empty is-small' }, t('emptyTitle')),
          ]),
          h('section', { key: 'detail', className: 'cl-detail' }, searchingNow
            ? h('div', { key: 'search-results' }, [
              h('div', { key: 'head', className: 'cl-detail-head' }, [
                h('div', { key: 'heading' }, [
                  h('h2', { className: 'cl-detail-title' }, t('searchResults')),
                  h('p', { key: 'meta', className: 'cl-detail-meta' }, search
                    ? (search.truncated
                      ? t('resultCapped', { shown: String(searchResults.length), total: String(search.total) })
                      : `${searchResults.length} ${t('resultCount')}`)
                    : t('searching')),
                ]),
              ]),
              searchError ? h('div', { key: 'search-error', className: 'cl-error' }, `${t('errorPrefix')}${searchError}`) : null,
              searchResults.length ? h('div', { key: 'list', className: 'cl-search-results' }, searchResults.map((result) => h('button', {
                key: entryKey(result.entry),
                type: 'button',
                className: 'cl-result',
                onClick: () => {
                  setSelectedId(result.sessionId);
                  setQuery('');
                },
              }, [
                h('span', { key: 'title', className: 'cl-result-title' }, result.title),
                h('time', {
                  key: 'time',
                  className: 'cl-time',
                  dateTime: new Date(result.entry.time).toISOString(),
                }, formatTime(result.entry.time)),
                h('span', { key: 'command', className: 'cl-result-command' }, result.entry.command),
              ]))) : searching ? h('div', { key: 'searching', className: 'cl-loading' }, t('searching')) : h('div', {
                key: 'empty',
                className: 'cl-empty',
              }, [
                h('div', { key: 'icon', className: 'cl-empty-icon' }, h(Icon, { size: 40 })),
                h('h2', { key: 'title' }, t('noResults')),
                h('p', { key: 'body' }, t('searchHint')),
              ]),
            ])
            : trimmedQuery.length === 1
              ? h('div', { key: 'hint', className: 'cl-empty' }, [
                h('div', { key: 'icon', className: 'cl-empty-icon' }, h(Icon, { size: 40 })),
                h('h2', { key: 'title' }, t('searchHint')),
              ])
              : !selectedId
                ? h('div', { key: 'empty', className: 'cl-empty' }, [
                  h('div', { key: 'icon', className: 'cl-empty-icon' }, h(Icon, { size: 40 })),
                  h('h2', { key: 'title' }, t('emptyTitle')),
                  h('p', { key: 'body' }, t('emptyBody')),
                ])
                : [
                  h('div', { key: 'head', className: 'cl-detail-head' }, [
                    h('div', { key: 'heading' }, [
                      h('h2', { key: 'title', className: 'cl-detail-title' }, detailTitle),
                      h('p', { key: 'meta', className: 'cl-detail-meta' }, [
                        `${entries.length} ${t('commands')}`,
                        detailCwd ? ` · ${t('cwd')}: ${detailCwd}` : '',
                      ]),
                      openError ? h('p', { key: 'open-error', className: 'cl-detail-error' }, t('openFailed', { error: openError })) : null,
                    ]),
                    h('button', {
                      key: 'open',
                      type: 'button',
                      className: 'cl-button',
                      onClick: () => open(selectedId),
                    }, t('openConversation')),
                  ]),
                  entriesError ? h('div', { key: 'entries-error', className: 'cl-error' }, `${t('errorPrefix')}${entriesError}`) : null,
                  visibleEntries.length ? h('div', { key: 'commands', className: 'cl-commands' }, visibleEntries.map((entry) => {
                    const key = entryKey(entry);
                    return h('article', { key, className: `cl-cmd ${newIds.has(key) ? 'is-new' : ''}` }, [
                      h('div', { key: 'head', className: 'cl-cmd-head' }, [
                        h('span', { key: 'tool', className: `cl-tool cl-tool-${toolClass(entry.tool)}` }, toolLabel(t, entry.tool)),
                        h('time', {
                          key: 'time',
                          className: 'cl-time',
                          dateTime: new Date(entry.time).toISOString(),
                        }, formatTime(entry.time)),
                        h('span', { key: 'seq', className: 'cl-seq' }, `#${entry.seq}`),
                        h('button', {
                          key: 'copy',
                          type: 'button',
                          className: 'cl-button cl-copy',
                          onClick: (event) => copy(entry, event),
                        }, copiedId === key ? t('copied') : copiedId === `selected:${key}` ? t('pressCopy') : t('copy')),
                      ]),
                      entry.description ? h('div', { key: 'desc', className: 'cl-desc' }, entry.description) : null,
                      h(CommandBlock, { key: 'command', text: entry.command }),
                      entry.commandTruncated ? h('div', { key: 'truncated', className: 'cl-cwd' }, t('truncated')) : null,
                      entry.cwd ? h('div', { key: 'cwd', className: 'cl-cwd' }, `${t('cwd')}: ${entry.cwd}`) : null,
                    ]);
                  })) : h('div', { key: 'empty', className: 'cl-empty' }, [
                    h('div', { key: 'icon', className: 'cl-empty-icon' }, h(Icon, { size: 40 })),
                    h('h2', { key: 'title' }, t('emptyTitle')),
                    h('p', { key: 'body' }, t('emptyBody')),
                  ]),
                ]),
        ]) : null,
      ]);
    }

    const CSS = `
.cl-page {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
  padding: 28px clamp(24px, 4vw, 48px) 0;
  color: var(--dsw-alias-label-primary);
  /* Containment context for the narrow-layout query below; the page has no fixed descendants. */
  container-type: inline-size;
}
.cl-page *, .cl-page *::before, .cl-page *::after { box-sizing: border-box; }
.cl-head { display: flex; flex: none; align-items: flex-start; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.cl-title { margin: 0; font-size: 20px; line-height: 28px; font-weight: 500; }
.cl-subtitle { margin: 6px 0 0; max-width: 720px; color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 20px; }
.cl-head-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.cl-live { display: inline-flex; align-items: center; gap: 6px; padding: 5px 9px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); font-size: 12px; }
.cl-live i { width: 7px; height: 7px; border-radius: 50%; background: var(--dsw-alias-state-idle-primary); }
.cl-live.is-live i { background: var(--dsw-alias-state-success-primary); box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-state-success-primary) 18%, transparent); }
.cl-live.is-stale i { background: var(--dsw-alias-state-warn-primary); }
.cl-button { appearance: none; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); padding: 7px 11px; font: inherit; font-size: 12.5px; cursor: pointer; }
.cl-button:hover { border-color: var(--dsw-alias-brand-primary); }
.cl-button:focus-visible, .cl-icon-button:focus-visible, .cl-group:focus-visible, .cl-result:focus-visible, .cl-command:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-brand-primary));
  outline-offset: 2px;
}
.cl-stats { display: flex; flex: none; gap: 10px; flex-wrap: wrap; margin: 20px 0 14px; }
.cl-stat { min-width: 120px; padding: 10px 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-layer-1); }
.cl-stat-label { display: block; color: var(--dsw-alias-label-secondary); font-size: 11px; letter-spacing: 0.06em; text-transform: uppercase; }
.cl-stat-value { display: block; margin-top: 4px; font-size: 18px; font-weight: 600; font-variant-numeric: tabular-nums; }
.cl-stat-value.is-time { font-size: 13px; line-height: 24px; }
.cl-toolbar { display: flex; flex: none; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 14px; }
.cl-search { display: flex; flex: 1; align-items: center; gap: 8px; min-width: 200px; height: 36px; padding: 0 10px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 9px; background: var(--dsw-alias-bg-base); }
.cl-search:focus-within { border-color: var(--dsw-alias-brand-primary); box-shadow: 0 0 0 2px color-mix(in srgb, var(--dsw-alias-brand-primary) 18%, transparent); }
.cl-search input { flex: 1; min-width: 0; border: 0; outline: 0; background: transparent; color: inherit; font: inherit; font-size: 13px; }
.cl-search input::placeholder { color: var(--dsw-alias-label-secondary); }
.cl-icon-button { appearance: none; border: 0; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 16px; line-height: 1; cursor: pointer; padding: 2px 4px; border-radius: 4px; }
.cl-banner { display: flex; flex: none; align-items: center; justify-content: space-between; gap: 10px; margin: 0 0 12px; padding: 9px 12px; border: 1px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 30%, transparent); border-radius: 8px; background: color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, transparent); color: var(--dsw-alias-label-primary); font-size: 12.5px; }
.cl-banner.is-ok { border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 35%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 8%, transparent); }
.cl-banner.is-warn { border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 35%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 8%, transparent); }
.cl-body { display: grid; flex: 1; min-height: 0; grid-template-columns: minmax(220px, 300px) minmax(0, 1fr); gap: 14px; align-items: stretch; }
.cl-groups { display: flex; flex-direction: column; min-height: 0; overflow: auto; border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px; background: var(--dsw-alias-bg-layer-1); }
.cl-groups-head { flex: none; padding: 10px 12px 8px; border-bottom: 1px solid var(--dsw-alias-border-l1); color: var(--dsw-alias-label-secondary); font-size: 11px; letter-spacing: 0.06em; text-transform: uppercase; }
.cl-group { position: relative; display: block; width: 100%; padding: 11px 12px; border: 0; border-bottom: 1px solid var(--dsw-alias-border-l1); background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.cl-group:last-child { border-bottom: 0; }
.cl-group:hover { background: var(--dsw-alias-bg-layer-2); }
.cl-group.is-selected { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, transparent); box-shadow: inset 3px 0 0 var(--dsw-alias-brand-primary); }
.cl-group-title { display: block; overflow: hidden; font-size: 13px; font-weight: 600; line-height: 18px; text-overflow: ellipsis; white-space: nowrap; }
.cl-group-meta { display: flex; justify-content: space-between; gap: 8px; margin-top: 4px; color: var(--dsw-alias-label-secondary); font-size: 11.5px; }
.cl-group-tools { display: block; margin-top: 3px; overflow: hidden; color: var(--dsw-alias-label-secondary); font-size: 11px; text-overflow: ellipsis; white-space: nowrap; }
.cl-delta { position: absolute; top: 10px; right: 10px; padding: 1px 6px; border-radius: 999px; background: color-mix(in srgb, var(--dsw-alias-brand-primary) 16%, transparent); color: var(--dsw-alias-brand-primary); font-size: 10.5px; font-weight: 600; }
.cl-detail { display: flex; flex-direction: column; min-height: 0; overflow-y: auto; border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px; background: var(--dsw-alias-bg-layer-1); }
.cl-detail-head { display: flex; flex: none; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 14px 16px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.cl-detail-title { margin: 0; font-size: 15px; line-height: 22px; font-weight: 600; }
.cl-detail-meta { margin: 4px 0 0; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; overflow-wrap: anywhere; }
.cl-detail-error { margin: 4px 0 0; color: var(--dsw-alias-state-error-primary); font-size: 12px; line-height: 18px; }
.cl-commands { display: flex; flex-direction: column; }
.cl-cmd { padding: 13px 16px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.cl-cmd:last-child { border-bottom: 0; }
.cl-cmd.is-new { animation: cl-flash 2.4s ease-out; }
@keyframes cl-flash { 0% { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, transparent); } 100% { background: transparent; } }
.cl-cmd-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.cl-tool { display: inline-flex; padding: 2px 7px; border: 1px solid; border-radius: 5px; font-size: 10.5px; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; }
.cl-tool-pwsh { color: var(--dsw-alias-brand-primary); border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 35%, transparent); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, transparent); }
.cl-tool-bash { color: var(--dsw-alias-state-success-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 35%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 8%, transparent); }
.cl-tool-terminal { color: var(--dsw-alias-state-warn-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 35%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 8%, transparent); }
.cl-time { color: var(--dsw-alias-label-secondary); font-size: 11.5px; font-variant-numeric: tabular-nums; }
.cl-seq { color: var(--dsw-alias-label-secondary); font-size: 11px; }
.cl-copy { margin-left: auto; padding: 4px 8px; font-size: 11.5px; }
.cl-desc { margin: 7px 0 0; color: var(--dsw-alias-label-secondary); font-size: 12.5px; line-height: 18px; }
.cl-command { max-height: 320px; margin: 8px 0 0; padding: 10px 11px; overflow: auto; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-base); color: inherit; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; line-height: 1.55; overflow-wrap: anywhere; white-space: pre-wrap; }
.cl-cwd { margin-top: 7px; color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 16px; overflow-wrap: anywhere; }
.cl-empty { padding: 48px 24px; text-align: center; color: var(--dsw-alias-label-secondary); }
.cl-empty.is-small { padding: 24px 16px; font-size: 12.5px; }
.cl-empty-icon { display: flex; align-items: center; justify-content: center; width: 44px; height: 44px; margin: 0 auto 12px; color: var(--dsw-alias-brand-primary); }
.cl-empty h2 { margin: 0; color: var(--dsw-alias-label-primary); font-size: 14px; font-weight: 600; }
.cl-empty p { max-width: 360px; margin: 6px auto 0; font-size: 12.5px; line-height: 1.6; }
.cl-loading { padding: 40px; color: var(--dsw-alias-label-secondary); font-size: 13px; text-align: center; }
.cl-error { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin: 12px 0; padding: 12px 14px; border: 1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary) 35%, transparent); border-radius: 10px; background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, transparent); color: var(--dsw-alias-label-primary); font-size: 13px; }
.cl-search-results { display: flex; flex-direction: column; }
.cl-result { display: block; width: 100%; padding: 12px 16px; border: 0; border-bottom: 1px solid var(--dsw-alias-border-l1); background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.cl-result:last-child { border-bottom: 0; }
.cl-result:hover { background: var(--dsw-alias-bg-layer-2); }
.cl-result-title { display: block; font-size: 12px; font-weight: 600; }
.cl-result .cl-time { display: block; margin-top: 2px; }
.cl-result-command { display: block; max-height: 120px; margin: 6px 0 0; overflow: auto; color: var(--dsw-alias-label-secondary); font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11.5px; line-height: 1.5; overflow-wrap: anywhere; white-space: pre-wrap; }
@container (max-width: 760px) {
  .cl-page { overflow: auto; }
  .cl-body { display: block; flex: none; }
  .cl-groups { max-height: 260px; margin-bottom: 14px; }
  .cl-detail { overflow: visible; }
}
@media (max-width: 640px) {
  .cl-page { padding: 20px 14px 0; }
  .cl-stats { gap: 8px; }
  .cl-stat { flex: 1; min-width: 0; }
  .cl-search { flex-basis: 100%; }
}
`;

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { zh, en }));
      const t = ctx.locale.bind(NS);
      let openSession;
      try {
        const workspace = ctx.get('uiWorkspace', false);
        openSession = workspace?.openSession?.bind(workspace);
      } catch {
        openSession = undefined;
      }
      ctx.slots.inject('main', () => ctx.slots.register({
        name: 'main',
        key: PANEL_ID,
        locale: NS,
        inject: () => ({}),
      }, (props) => h(Panel, { t: props.t, openSession })));
      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
        name: 'sidebar.panellist',
        id: PANEL_ID,
        order: 25,
        label: () => t('sidebarLabel'),
        locale: NS,
      }, Icon));
    }

    return { inject: ['slots', 'locale'], apply };
  },
});
