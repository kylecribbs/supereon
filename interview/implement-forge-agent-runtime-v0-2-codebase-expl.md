# Forge Agent Runtime v0.2 — Codebase Exploration + Git Awareness + Better Agent Behavior

## Summary

Make Forge chat feel like OpenCode/Cline/Cursor agent mode by giving the agent tools to inspect the codebase before editing, understand the repo, check git state, apply safer edits, run verification commands, and recover from errors. This is a small, safe milestone — no giant rewrite.

---

## 1. Architecture Decisions

| Decision | Resolution |
|----------|-----------|
| Tool definition system | **ai-tools.ts + tool-executor.ts only.** workspace-tools.ts is left untouched. |
| Git tool architecture | **Hybrid** — dedicated endpoints in workspace-agent, exposed as first-class tools in forge-ui via agent-client. |
| Agent prompt delivery | **Both** — new DB migration 019 updates agent rows + runtime override layer in ai-engine.ts for future flexibility. |
| delete_file tool | **Add now** as a first-class tool in ai-tools.ts and tool-executor.ts. |
| Frontend changes | **None** for v0.2. Existing SSE streaming path unchanged. |

---

## 2. Files Changed

### New files

| File | Purpose |
|------|---------|
| `packages/workspace-agent/src/search-ops.ts` | Grep and find implementation (rg with Node.js fallback) |
| `packages/workspace-agent/src/git-ops.ts` | Git status, diff, log operations |

### Modified files

| File | Changes |
|------|---------|
| `packages/workspace-agent/src/server.ts` | Add routes for search, find, and git endpoints |
| `packages/forge-ui/src/lib/agent-client.ts` | Add client methods for new workspace-agent endpoints |
| `packages/forge-ui/src/lib/ai-tools.ts` | Add tool schemas for grep, find_files, git_status, git_diff, git_log, delete_file; update AGENT_MODE_CONFIG |
| `packages/forge-ui/src/lib/tool-executor.ts` | Add execution cases for new tools; add mode enforcement; improve run_command output |
| `packages/forge-ui/src/lib/ai-engine.ts` | Add runtime prompt override layer for agent behavior |

### Migration

| File | Purpose |
|------|---------|
| Migration 019 in `packages/forge-ui/src/lib/db.ts` | UPDATE developer and orchestrator agent rows with improved system prompts |

---

## 3. Workspace Search Tools

### 3.1 New file: `packages/workspace-agent/src/search-ops.ts`

Implements two exported functions.

#### `grepFiles(workspacePath: string, params: GrepParams): GrepResult[]`

```ts
interface GrepParams {
  pattern: string;
  path?: string;       // subdirectory relative to workspace root, defaults to ""
  include?: string;    // file glob filter, e.g. "*.ts"
  maxResults?: number; // default 50, max 200
}

interface GrepResult {
  file: string;    // relative path from workspace root
  line: number;
  content: string; // matching line, trimmed
}
```

Behavior:
- Search only inside `/workspace` (enforce with path resolution).
- Exclude directories: `.git`, `node_modules`, `.next`, `dist`, `build`, `coverage`, `.turbo`, `.cache`.
- Prefer `rg` (ripgrep) if available on the system. Construct command:
  ```
  rg --no-heading --line-number --max-count <maxResults> --glob '!{.git,node_modules,...}' <pattern> <searchPath>
  ```
- If `rg` is not available, fall back to Node.js recursive `fs.readdir` + `readline` search.
- If `include` is provided, filter by glob match on filename.
- Cap total output to `maxResults` entries.
- Return array of GrepResult.

#### `findFiles(workspacePath: string, params: FindParams): FindResult[]`

```ts
interface FindParams {
  query?: string;     // substring match on filename
  glob?: string;      // glob pattern match on filename, e.g. "**/*.test.ts"
  path?: string;      // subdirectory relative to workspace root
  maxResults?: number; // default 100, max 500
}

interface FindResult {
  path: string;       // relative path from workspace root
  type: "file" | "directory";
  size: number;       // bytes, files only
}
```

Behavior:
- Walk directory tree under `/workspace`.
- Exclude same directories as grep.
- Filter by `query` (substring) and/or `glob` (pattern match).
- Return matching entries sorted by modification time (newest first).
- Cap at `maxResults`.

### 3.2 Server routes in `packages/workspace-agent/src/server.ts`

Add three new routes, all authenticated (same `X-Forge-Agent-Token` / Bearer pattern as existing routes).

#### `POST /search/grep`

Request body:
```json
{
  "pattern": "string",
  "path": "optional string",
  "include": "optional string",
  "maxResults": 50
}
```

Response:
```json
{
  "results": [
    { "file": "src/app.ts", "line": 42, "content": "export function main() {" }
  ],
  "total": 1,
  "truncated": false
}
```

#### `POST /search/find`

Request body:
```json
{
  "query": "optional string",
  "glob": "optional string",
  "path": "optional string",
  "maxResults": 100
}
```

Response:
```json
{
  "results": [
    { "path": "src/app.ts", "type": "file", "size": 2048 }
  ],
  "total": 1,
  "truncated": false
}
```

Security:
- Both endpoints validate that resolved path stays within `/workspace` (same path traversal protection as file-ops).
- Reject patterns that look like regex DoS (cap pattern length at 500 chars).

---

## 4. Git Tools

### 4.1 New file: `packages/workspace-agent/src/git-ops.ts`

Three exported functions. All run `git` as a subprocess with `cwd` enforced to `/workspace`.

#### `gitStatus(workspacePath: string): GitStatusResult`

```ts
interface GitStatusResult {
  isRepo: boolean;
  branch: string;        // current branch name or detached HEAD
  clean: boolean;        // working tree clean?
  staged: string[];      // staged file paths
  unstaged: string[];    // unstaged changed file paths
  untracked: string[];   // untracked file paths
  summary: string;       // human-readable one-liner
}
```

Implementation:
- `git rev-parse --is-inside-work-tree` → if non-zero exit, `isRepo: false`, return early.
- `git branch --show-current` → branch name.
- `git status --porcelain=v2` → parse into staged/unstaged/untracked.
- Build `summary` string like `"On branch main, 3 modified, 1 untracked"`.

#### `gitDiff(workspacePath: string, params: GitDiffParams): GitDiffResult`

```ts
interface GitDiffParams {
  file?: string;     // specific file, optional
  staged?: boolean;  // show staged changes, default false
}

interface GitDiffResult {
  diff: string;       // unified diff output
  truncated: boolean; // true if output was capped
  summary: string;    // brief summary if truncated
}
```

Implementation:
- Build command: `git diff [--staged] [-- <file>]`.
- Capture stdout, cap at 50,000 characters.
- If truncated, set `truncated: true` and `summary` to a note like "Output truncated. Use file parameter to request a specific file."

#### `gitLog(workspacePath: string, params: GitLogParams): GitLogResult`

```ts
interface GitLogParams {
  limit?: number;    // default 10, max 50
  file?: string;     // filter by file path
}

interface GitLogEntry {
  hash: string;      // short hash
  author: string;
  date: string;      // ISO format
  message: string;   // first line only
}

interface GitLogResult {
  commits: GitLogEntry[];
  total: number;
}
```

Implementation:
- `git log --format="%h|%an|%aI|%s" -n <limit> [-- <file>]`.
- Parse pipe-delimited output into entries.
- Cap `limit` at 50.

### 4.2 Server routes in `packages/workspace-agent/src/server.ts`

Add three routes, all authenticated.

#### `GET /git/status`

No request body. Response:
```json
{
  "isRepo": true,
  "branch": "main",
  "clean": false,
  "staged": ["src/app.ts"],
  "unstaged": [],
  "untracked": ["notes.txt"],
  "summary": "On branch main, 1 staged, 1 untracked"
}
```

#### `GET /git/diff?file=&staged=`

Query parameters: `file` (optional), `staged` (optional, "true"). Response:
```json
{
  "diff": "diff --git a/src/app.ts ...",
  "truncated": false,
  "summary": ""
}
```

#### `GET /git/log?limit=&file=`

Query parameters: `limit` (optional), `file` (optional). Response:
```json
{
  "commits": [
    { "hash": "a1b2c3d", "author": "Kyle", "date": "2025-06-02T10:00:00Z", "message": "Add search tools" }
  ],
  "total": 1
}
```

Security:
- All git commands run with `cwd` set to `/workspace`. Never accept user-supplied `cwd`.
- Only these three specific git operations are supported. No arbitrary subcommands.
- `git_commit`, `git_push`, `git_checkout`, etc. are **not** exposed in v0.2.
- Validate that any `file` parameter doesn't escape `/workspace` via path traversal.

---

## 5. Forge-UI Tool Wiring

### 5.1 `packages/forge-ui/src/lib/agent-client.ts`

Add these methods to the `AgentClient` class:

```ts
async grepFiles(params: {
  pattern: string;
  path?: string;
  include?: string;
  maxResults?: number;
}): Promise<{ results: GrepResult[]; total: number; truncated: boolean }>

async findFiles(params: {
  query?: string;
  glob?: string;
  path?: string;
  maxResults?: number;
}): Promise<{ results: FindResult[]; total: number; truncated: boolean }>

async gitStatus(): Promise<GitStatusResult>
async gitDiff(params?: { file?: string; staged?: boolean }): Promise<GitDiffResult>
async gitLog(params?: { limit?: number; file?: string }): Promise<GitLogResult>
```

These call the corresponding workspace-agent endpoints via `this.request<T>(...)`.

Also add a proper `deleteFile` method (the current one shells out to `rm`):
```ts
async deleteFile(path: string): Promise<void> {
  await this.request(`/files/content?path=${encodeURIComponent(path)}`, {
    method: "DELETE",
  });
}
```

### 5.2 `packages/forge-ui/src/lib/ai-tools.ts`

Add Zod schemas for the new tools:

```ts
const grepSchema = z.object({
  pattern: z.string().describe("Regex or substring to search for"),
  path: z.string().optional().describe("Subdirectory to search (default: workspace root)"),
  include: z.string().optional().describe("File glob filter (e.g. '*.ts')"),
  maxResults: z.number().optional().describe("Max results (default: 50, max: 200)"),
});

const findFilesSchema = z.object({
  query: z.string().optional().describe("Substring to match against file names"),
  glob: z.string().optional().describe("Glob pattern (e.g. '**/*.test.ts')"),
  path: z.string().optional().describe("Subdirectory to search"),
  maxResults: z.number().optional().describe("Max results (default: 100, max: 500)"),
});

const gitStatusSchema = z.object({});

const gitDiffSchema = z.object({
  file: z.string().optional().describe("Specific file to diff"),
  staged: z.boolean().optional().describe("Show staged changes (default: false)"),
});

const gitLogSchema = z.object({
  limit: z.number().optional().describe("Number of commits (default: 10, max: 50)"),
  file: z.string().optional().describe("Filter by file path"),
});

const deleteFileSchema = z.object({
  path: z.string().describe("File path relative to workspace root"),
});
```

Add these to the `AI_TOOLS` array with appropriate descriptions.

### 5.3 Update `AGENT_MODE_CONFIG`

```ts
// Read-only tools (shared across ask, plan, debug)
const READ_ONLY_TOOLS = [
  "read_file", "list_files", "find_files", "grep",
  "git_status", "git_diff", "git_log",
];

// Mode configs
ask: {
  tools: [...READ_ONLY_TOOLS],
  systemPromptSuffix: "You are in ASK mode. You can only read files, search, and inspect git state. You MUST NOT create, edit, or delete any files. You MUST NOT run commands. Only explain and suggest.",
}

plan: {
  tools: [...READ_ONLY_TOOLS, "create_plan", "update_plan_step", "create_scrum_board", "update_scrum_task"],
  // ... existing prompt suffix
}

debug: {
  tools: [...READ_ONLY_TOOLS, "run_command"],
  // ... existing prompt suffix
}

code: {
  tools: [
    "create_file", "edit_file", "delete_file",
    "read_file", "list_files", "find_files", "grep",
    "git_status", "git_diff", "git_log",
    "run_command",
    "deploy", "run_compliance_check", "create_crd",
    "update_memory", "create_plan", "update_plan_step",
    "spawn_subagent", "delegate",
    "create_scrum_board", "update_scrum_task",
  ],
  // ... existing prompt suffix
}
```

### 5.4 `packages/forge-ui/src/lib/tool-executor.ts`

#### Add new tool cases

Add switch cases for each new tool. All require agent to be running (add to `needsAgent` check):

```ts
const needsAgent =
  toolName === "create_file" ||
  toolName === "edit_file" ||
  toolName === "read_file" ||
  toolName === "list_files" ||
  toolName === "delete_file" ||
  toolName === "run_command" ||
  toolName === "grep" ||
  toolName === "find_files" ||
  toolName === "git_status" ||
  toolName === "git_diff" ||
  toolName === "git_log";
```

New cases:

```ts
case "delete_file": {
  const { path } = args as { path: string };
  await agentClient.deleteFile(path);
  result = `File deleted: ${path}`;
  break;
}

case "grep": {
  const grepArgs = args as { pattern: string; path?: string; include?: string; maxResults?: number };
  const grepResult = await agentClient.grepFiles(grepArgs);
  result = JSON.stringify(grepResult, null, 2);
  break;
}

case "find_files": {
  const findArgs = args as { query?: string; glob?: string; path?: string; maxResults?: number };
  const findResult = await agentClient.findFiles(findArgs);
  result = JSON.stringify(findResult, null, 2);
  break;
}

case "git_status": {
  const status = await agentClient.gitStatus();
  result = JSON.stringify(status, null, 2);
  break;
}

case "git_diff": {
  const diffArgs = args as { file?: string; staged?: boolean };
  const diff = await agentClient.gitDiff(diffArgs);
  result = diff.truncated
    ? `${diff.summary}\n\n${diff.diff}`
    : diff.diff;
  break;
}

case "git_log": {
  const logArgs = args as { limit?: number; file?: string };
  const log = await agentClient.gitLog(logArgs);
  result = JSON.stringify(log, null, 2);
  break;
}
```

#### Add server-side mode enforcement

Extend `ToolExecutionContext` with mode:

```ts
export interface ToolExecutionContext {
  workspaceId: string;
  userId: string;
  workspaceSlug: string;
  agentUrl: string | null;
  agentToken?: string;
  mode?: AgentMode;  // NEW
}
```

Add enforcement at the top of `executeToolCall`, after parsing args:

```ts
const WRITE_TOOLS = new Set(["create_file", "edit_file", "delete_file", "run_command"]);
const COMMAND_TOOLS = new Set(["run_command"]);

if (context.mode) {
  const allowed = AGENT_MODE_CONFIG[context.mode].tools;
  if (!allowed.includes(toolName)) {
    return {
      tool_call_id: toolCall.id,
      role: "tool",
      content: `Tool "${toolName}" is not available in ${context.mode} mode. Allowed tools: ${allowed.join(", ")}`,
      error: true,
    };
  }
}
```

Thread `mode` through from `ai-engine.ts` where the tool call is dispatched. The engine already knows the mode from the session.

#### Improve run_command output

```ts
case "run_command": {
  const { command, cwd, timeout } = args as {
    command: string;
    cwd?: string;
    timeout?: number;
  };
  const startTime = Date.now();
  const execResult = await agentClient.execute(
    command, undefined, cwd, undefined, (timeout || 30) * 1000,
  );
  const durationMs = Date.now() - startTime;

  result = JSON.stringify({
    command,
    cwd: cwd || "/workspace",
    exitCode: execResult.exitCode,
    stdout: execResult.stdout.slice(0, 50000),
    stderr: execResult.stderr.slice(0, 10000),
    timedOut: execResult.exitCode === 124 || execResult.exitCode === null,
    durationMs,
  }, null, 2);
  break;
}
```

Also update the `ExecuteResult` interface in agent-client.ts to include optional `timedOut`:
```ts
export interface ExecuteResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  timedOut?: boolean;  // NEW
}
```

And in workspace-agent server.ts `/execute` handler, detect timeout and set `timedOut: true`.

---

## 6. Agent System Prompt

### 6.1 Runtime override layer in `ai-engine.ts`

Add a function that extends the agent's base prompt with v0.2 behavioral rules:

```ts
function getEnhancedSystemPrompt(agentName: string, basePrompt: string): string {
  // Only enhance the developer and orchestrator agents
  if (agentName !== "developer" && agentName !== "orchestrator") {
    return basePrompt;
  }

  return `${basePrompt}

## Behavioral Rules (Runtime v0.2)

1. **Inspect before editing.** Always explore the workspace structure before making changes. Use \`list_files\`, \`find_files\`, \`grep\`, \`read_file\`, and \`git_status\` to understand the project.

2. **Make small targeted changes.** Prefer \`edit_file\` with search/replace over full file rewrites. Make incremental edits.

3. **Verify your work.** After making changes, run appropriate verification commands when available:
   - TypeScript/JavaScript: \`pnpm typecheck\`, \`pnpm test\`, \`pnpm build\`
   - Python: \`pytest\`, \`mypy .\`
   - General: \`npm test\`, \`npm run build\`
   - Detect the right commands by reading \`package.json\`, \`Makefile\`, \`pyproject.toml\`, or similar config files first.

4. **Handle errors gracefully.** If a command fails, read the error output, inspect the relevant files with \`grep\` and \`read_file\`, and attempt one reasonable fix. Do not give up after a single failure.

5. **Review before summarizing.** When you have made edits, use \`git_diff\` to review your changes before presenting the final answer.

6. **Ground your answers.** Your final answer must summarize:
   - Files changed (with paths)
   - Verification commands run and their results
   - Remaining issues or blockers

7. **Do not ask for file paths** when you can discover them yourself by inspecting the repo.

8. **Do not claim success** without checking files and, where practical, running verification.

9. **Avoid destructive commands.** Never run \`rm -rf /\`, force-push, drop databases, or similar. Prefer safe alternatives.

10. **Do not modify unrelated files.** Stay focused on the user's request.`;
}
```

Use this in the `buildSystemPrompt` flow, wrapping the base agent prompt from the DB.

### 6.2 DB Migration 019

Add migration 019 in `packages/forge-ui/src/lib/db.ts` that UPDATEs the developer and orchestrator agent prompts with the same behavioral rules appended. This ensures existing deployments get the update even without relying on the runtime layer alone.

```sql
-- Migration 019: Update developer and orchestrator agent prompts for v0.2

UPDATE forge_ui.agents
SET system_prompt = system_prompt || $BEHAVIORAL_RULES
WHERE name = 'developer';

UPDATE forge_ui.agents
SET system_prompt = system_prompt || $BEHAVIORAL_RULES
WHERE name = 'orchestrator';
```

The `$BEHAVIORAL_RULES` text is the same as the runtime layer above, ensuring consistency.

---

## 7. Mode Enforcement Summary

Enforcement happens at two levels:

1. **Prompt-level (existing):** `getToolDefinitions(mode)` filters which tools are sent to the model. This prevents the model from requesting blocked tools.

2. **Execution-level (new):** `executeToolCall()` in tool-executor.ts checks the mode before executing any tool. If the tool is not allowed for the current mode, it returns a structured error. This is a safety net in case the model somehow requests a blocked tool.

Mode → Tool matrix:

| Tool | ask | plan | debug | code |
|------|-----|------|-------|------|
| `read_file` | ✅ | ✅ | ✅ | ✅ |
| `list_files` | ✅ | ✅ | ✅ | ✅ |
| `find_files` | ✅ | ✅ | ✅ | ✅ |
| `grep` | ✅ | ✅ | ✅ | ✅ |
| `git_status` | ✅ | ✅ | ✅ | ✅ |
| `git_diff` | ✅ | ✅ | ✅ | ✅ |
| `git_log` | ✅ | ✅ | ✅ | ✅ |
| `create_file` | ❌ | ❌ | ❌ | ✅ |
| `edit_file` | ❌ | ❌ | ❌ | ✅ |
| `delete_file` | ❌ | ❌ | ❌ | ✅ |
| `run_command` | ❌ | ❌ | ✅ | ✅ |
| `create_plan` | ❌ | ✅ | ❌ | ✅ |
| `update_plan_step` | ❌ | ✅ | ❌ | ✅ |
| `create_scrum_board` | ❌ | ✅ | ❌ | ✅ |
| `update_scrum_task` | ❌ | ✅ | ❌ | ✅ |
| `deploy` | ❌ | ❌ | ❌ | ✅ |
| `run_compliance_check` | ❌ | ❌ | ❌ | ✅ |
| `create_crd` | ❌ | ❌ | ❌ | ✅ |
| `update_memory` | ❌ | ❌ | ❌ | ✅ |
| `spawn_subagent` | ❌ | ❌ | ❌ | ✅ |
| `delegate` | ❌ | ❌ | ❌ | ✅ |

When a tool is blocked, the error returned to the model includes the mode name and allowed tools list. This error also appears in the SSE `tool_result` event so the UI can display it.

---

## 8. Acceptance Criteria

### Test 1: Architecture summary

**User:** "Figure out what this app is and summarize the architecture."

Agent should:
- `list_files` → see top-level structure
- `read_file` → inspect `package.json`, `tsconfig.json`, or similar
- `find_files` / `grep` → dig deeper if needed
- Provide a grounded summary with file paths and package references

### Test 2: README edit

**User:** "Add a small README section explaining how to run the app."

Agent should:
- `list_files` + `read_file` → understand repo structure
- `read_file` → read existing README and package files
- `edit_file` → add section to README
- `git_diff` → review the change
- Summarize: file changed, what was added

### Test 3: TypeScript error fix

**User:** "Fix the TypeScript error."

Agent should:
- `run_command` → run typecheck to find errors
- `read_file` / `grep` → inspect error location
- `edit_file` → fix the issue
- `run_command` → re-run typecheck to verify
- Summarize: file changed, error fixed, verification result

### Test 4: Plan mode enforcement

**User (plan mode):** "Plan how to add authentication."

Agent should:
- `read_file`, `list_files`, `grep`, `git_status` → inspect codebase
- `create_plan` → create structured plan
- NOT call `create_file`, `edit_file`, `delete_file`, or `run_command`
- If it tries, the tool returns a mode-blocked error

### Test 5: Search for token usage

**User:** "Search where workspace agent tokens are used."

Agent should:
- `grep` → search for token-related strings
- `read_file` → inspect relevant files
- Explain data flow with specific file paths and line numbers

---

## 9. Implementation Order

1. **search-ops.ts** — Pure logic, easy to test in isolation
2. **git-ops.ts** — Pure logic, easy to test in isolation
3. **server.ts routes** — Wire search + git endpoints into workspace-agent
4. **agent-client.ts** — Add client methods for new endpoints
5. **ai-tools.ts** — Add schemas and update AGENT_MODE_CONFIG
6. **tool-executor.ts** — Add cases + mode enforcement
7. **ai-engine.ts** — Add runtime prompt layer + thread mode into context
8. **db.ts migration 019** — Update agent prompts in DB
9. **Test** — Run through all 5 acceptance scenarios manually

---

## 10. Limitations (v0.3 backlog)

- **Live command streaming** — `run_command` returns after completion; no real-time stdout streaming.
- **git commit / push** — Read-only git only for v0.2. Commit/write git tools need approval gating.
- **File watch / diff preview** — No live file change preview in UI.
- **Tool approval flow** — All tools execute immediately. v0.3 may add human-in-the-loop approval for write commands.
- **Workspace-tools.ts consolidation** — The unused Vercel AI SDK tool file is left as-is; future cleanup can unify or remove it.
- **Search performance** — Node.js fallback for grep is not indexed; large repos may be slow. Future: consider persistent search index.
