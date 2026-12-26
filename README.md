# Command ledger · 命令记录

A [DeepSeek Harness](https://github.com/deepseek-ai) plugin that records **every shell command run in every conversation**, groups them by conversation, keeps them in time order, and saves them the moment they run.

一个 DeepSeek Harness 插件：把**所有对话里执行过的每一条 shell 命令**按对话分类、按时间顺序实时保存下来，并提供一个左侧栏面板随时查看、搜索和复制。

---

## 它能做什么

- **实时保存**：命令一提交到会话日志就落盘，不用等对话结束，也不用手动导出。
- **按对话分类**：每个会话一组，显示命令条数、时间范围、用到的工具。
- **按时间排序**：组内按执行顺序排列，可一键切换正序 / 倒序。
- **全量搜索**：跨所有对话搜索命令原文和命令说明，并明确提示结果是否被截断。
- **历史补录**：首次启用时自动扫描已有的会话日志，把装插件之前的历史命令一并补进来。
- **一键打开对话**：从面板直接跳到该命令所属的对话。

## 安装

需要 DeepSeek Harness `0.3.0-rc.4` 或更新版本。

### 方式一：从本地目录安装（推荐）

```bash
git clone https://github.com/never-give-up-cn/dsh-command-ledger.git
```

然后在 DSH 的 **Plugins** 页面选择 **Add plugin**，指向克隆出来的目录。

或者用命令行工具安装：

```bash
dsh --profile <profile> plugin install /path/to/dsh-command-ledger
```

### 方式二：作为 bundle 加入 profile

把本仓库克隆到任意目录，然后在 profile 的 `package.json` 里加依赖和 bundle：

```json
{
  "dependencies": {
    "@local/dsh-command-ledger": "link:/path/to/dsh-command-ledger"
  },
  "dsh": {
    "profile": {
      "bundles": ["@local/dsh-command-ledger"]
    }
  }
}
```

## 使用

安装启用后，左侧栏会出现一个终端图标（**Command ledger** / **命令记录**）。点开就是面板：

| 区域 | 说明 |
| --- | --- |
| 顶部统计 | 命令总数、对话总数、最近一条命令的时间 |
| 实时状态 | 绿色圆点表示正在实时保存；可暂停 / 继续，也可手动刷新 |
| 搜索框 | 输入至少 2 个字符，跨全部对话搜索命令 |
| 左侧列表 | 所有对话，按最近命令时间倒序；有新增命令时显示 `+N` 角标 |
| 右侧详情 | 选中对话的全部命令，按时间排列；每条可单独复制 |
| 打开对话 | 右上角按钮，直接跳到该对话 |

## 记录哪些命令

只记录**真正执行 shell 命令**的工具调用：

| 工具 | 记录内容 |
| --- | --- |
| `pwsh` | `command` 全文、工作目录、模型填写的说明 |
| `bash` | 同上 |
| `terminal_send` | 发送到持久终端的文本 |

文件读写、网页请求、子代理调用等其它工具**不会**被记录。

单条命令超过 200,000 字符会被截断，并在界面上标注。

## 数据存在哪

```
%USERPROFILE%\.dsh\command-ledger\
├── sessions\<base64url(会话id)>.jsonl   # 每个对话一个文件，一行一条命令
└── scanned.json                          # 历史补录水印
```

- 文件是追加写的 JSONL，每行一条命令，含 `id`、`seq`、`time`、`tool`、`command`、`cwd`、`description`。
- 删除整个 `command-ledger` 目录即可清空全部记录，插件会在下次启动时重建。
- 记录是**会话日志的派生视图**，会话日志本身才是唯一事实来源；删掉插件不会影响任何对话。

## 它是怎么工作的

1. **实时捕获**：监听 DSH 的 `session/event` 事件，遇到 `tool/call` 就判断工具名，命中上面三种之一便追加写入对应对话的文件。
2. **历史补录**：直接读取 `%USERPROFILE%\.dsh\sessions\**\session.v4.jsonl.zstd`，用 `zlib.zstdDecompressSync` 解压后只解析含 `"tool/call"` 的行。实测约 8 毫秒一个会话，比逐会话调用 `sessionQuery` 快约 200 倍。
3. **增量续扫**：`scanned.json` 记录每个日志读到哪、文件 mtime 是多少；下次启动只重读变化过的日志。
4. **面板取数**：宿主端注册 `/command-ledger/api/*` 三个接口，客户端每 2 秒轮询；选中对话用 `sinceSeq` 游标只拉新增命令，不重复下载全文。

### 接口

| 路径 | 说明 |
| --- | --- |
| `GET /command-ledger/api/state` | 全部分组、总数、补录状态 |
| `GET /command-ledger/api/session?sessionId=&sinceSeq=` | 某个对话的命令，`sinceSeq` 之后的部分 |
| `GET /command-ledger/api/search?q=&limit=` | 跨对话搜索，返回 `total` / `truncated` |

接口只接受**同源**且带 `x-command-ledger-request: 1` 头的请求，不对其它来源暴露命令内容。

## 限制

- 只记录 shell 命令类工具，不记录其它工具调用。
- 补录依赖 DSH 会话日志的落盘格式（`session.v4.jsonl.zstd`）。换用别的持久化后端时，历史补录会退化，但**实时捕获不受影响**。
- 面板每 2 秒轮询一次；命令量极大时（数万条以上）搜索会慢一些。
- 界面文案目前提供中文和英文。

## 开发

无构建步骤，纯 ESM + 浏览器原生模块加载：

```
index.js          宿主端：捕获、落盘、补录、HTTP 接口
client.js         客户端：左侧栏图标 + 主面板
cordis.patch.yml  bundle 补丁
locale/           中英文案
icon.svg          插件图标
```

改完文件后，在 DSH 里对 `@local/dsh-command-ledger` 执行一次启用操作即可热重载；客户端改动会随 Client HMR 推送到已打开的页面。

## 许可

[MIT](LICENSE)
