---
sessionID: ses_174a0fb94ffejVMZmpWDsczhxT
baseMessageCount: 0
updatedAt: 2026-06-03T04:41:27.700Z
---

# Implement Forge Agent Runtime v0.2: Codebase Exploration + Git Awareness + Better Agent Behavior.

Do not rewrite the chat system. Build on the existing `/api/workspaces/[id]/chat/stream` path, `AIEngine`, `tool-executor`, and `workspace-agent`.

Current state from platform report:

* Main agentic chat path is `packages/forge-ui/src/app/api/workspaces/[id]/chat/stream/route.ts`
* Agent loop is in `packages/forge-ui/src/lib/ai-engine.ts`
* Tools are defined in `packages/forge-ui/src/lib/ai-tools.ts`
* Tools execute through `packages/forge-ui/src/lib/tool-executor.ts`
* Workspace agent is in `packages/workspace-agent/src/server.ts`
* File ops are in `packages/workspace-agent/src/file-ops.ts`
* Agent client is in `packages/forge-ui/src/lib/agent-client.ts`
* Existing tools include `create_file`, `edit_file`, `read_file`, `list_files`, and `run_command`
* The agent loop already supports multiple iterations
* Tool results are already fed back to the model
* SSE tool events already stream to the UI

Goal:
Make Forge chat feel much more like OpenCode/Cline/Cursor agent mode by giving the agent enough tools and prompting to inspect the codebase before editing, understand the repo, check git state, apply safer edits, run verification commands, and recover from errors.

Implement this as a small, safe milestone. Do not make a giant rewrite.

## 1. Add workspace search tools

Add a content search capability to the workspace-agent.

Files likely involved:

* `packages/workspace-agent/src/server.ts`
* `packages/workspace-agent/src/file-ops.ts`
* possibly new file: `packages/workspace-agent/src/search-ops.ts`
* `packages/forge-ui/src/lib/agent-client.ts`
* `packages/forge-ui/src/lib/ai-tools.ts`
* `packages/forge-ui/src/lib/tool-executor.ts`
* `packages/forge-ui/src/lib/workspace-tools.ts`

Add tools:

### `grep`

Search file contents under `/workspace`.

Input:

```ts
{
  pattern: string;
  path?: string;
  include?: string;
  maxResults?: number;
}
```

Behavior:

* Search only inside `/workspace`
* Exclude heavy folders:

  * `.git`
  * `node_modules`
  * `.next`
  * `dist`
  * `build`
  * `coverage`
  * `.turbo`
  * `.cache`
* Prefer `rg` if available
* Fall back to safe Node.js recursive search if `rg` is not installed
* Return concise results with file path, line number, and matching line
* Cap output to avoid huge tool responses

### `find_files`

Search file names under `/workspace`.

Input:

```ts
{
  query?: string;
  glob?: string;
  path?: string;
  maxResults?: number;
}
```

Behavior:

* Search only inside `/workspace`
* Exclude the same heavy folders
* Return matching file paths with type and size where available

## 2. Add git tools

Add git awareness so the agent can inspect changes before and after edits.

Files likely involved:

* new file: `packages/workspace-agent/src/git-ops.ts`
* `packages/workspace-agent/src/server.ts`
* `packages/forge-ui/src/lib/agent-client.ts`
* `packages/forge-ui/src/lib/ai-tools.ts`
* `packages/forge-ui/src/lib/tool-executor.ts`
* `packages/forge-ui/src/lib/workspace-tools.ts`

Add tools:

### `git_status`

Input:

```ts
{}
```

Output:

* branch
* porcelain status
* whether repo exists
* concise human-readable summary

### `git_diff`

Input:

```ts
{
  file?: string;
  staged?: boolean;
}
```

Output:

* unified diff
* cap output size
* if too large, return summary and ask the agent to request a specific file

### `git_log`

Input:

```ts
{
  limit?: number;
  file?: string;
}
```

Output:

* recent commits

Security:

* All git commands must run with cwd inside `/workspace`
* Do not allow arbitrary git subcommands
* Do not add `git_commit` yet unless it is clearly gated by approval. For this milestone, read-only git tools are enough.

## 3. Improve the coding-agent system prompt

Find the existing agent prompts/migrations and the runtime prompt builder.

Files likely involved:

* `packages/forge-ui/src/lib/ai-engine.ts`
* agent seed migration in `packages/forge-ui/src/lib/db.ts`
* any admin agent prompt storage code

Update the Developer/Orchestrator behavior so it follows this loop:

1. Inspect the workspace before editing.
2. Use `list_files`, `find_files`, `grep`, `read_file`, and `git_status` to understand the project.
3. Make small targeted changes.
4. Prefer `edit_file` or patch-like edits over full rewrites when possible.
5. Run appropriate verification commands when available:

   * `pnpm test`
   * `pnpm typecheck`
   * `pnpm build`
   * `npm test`
   * `npm run build`
   * language/framework-specific checks based on detected files
6. If a command fails, read the error, inspect relevant files, and attempt one reasonable fix.
7. Use `git_diff` before final summary when edits were made.
8. Final answer must summarize:

   * files changed
   * verification commands run
   * remaining issues or blockers

Important:

* The agent should not ask the user for file paths when it can inspect the repo.
* The agent should not claim success without checking files and, where practical, running verification.
* The agent should avoid destructive commands.
* The agent should not modify unrelated files.

## 4. Enforce mode-specific tools server-side

Current report says agent modes exist, but plan mode enforcement may be prompt-based or incomplete.

Make sure server-side tool execution enforces:

* `ask` mode: read-only tools only
* `plan` mode: read-only tools plus planning/scrum tools only
* `code` mode: read/write/command tools
* `debug` mode: read-only plus command execution

Read-only tools:

* `list_files`
* `read_file`
* `find_files`
* `grep`
* `git_status`
* `git_diff`
* `git_log`

Write/command tools:

* `create_file`
* `edit_file`
* `delete_file`
* `run_command`

If a tool is blocked by mode, return a structured tool error that is also visible in the SSE tool result.

## 5. Improve command failure feedback

Do not build full live command streaming yet. That can be v0.3.

For now:

* Ensure `run_command` returns:

  * command
  * cwd
  * exitCode
  * stdout
  * stderr
  * timedOut
  * durationMs
* Ensure failed commands are still returned to the model as tool results
* Ensure the agent prompt tells the model to inspect errors and continue when reasonable

## 6. Keep existing streaming path

Do not move the UI back to `/chat/ai`.
Do not rewrite the frontend streaming stack.
The main path should remain:

* `packages/forge-ui/src/hooks/use-chat-stream.ts`
* `packages/forge-ui/src/app/api/workspaces/[id]/chat/stream/route.ts`
* `packages/forge-ui/src/lib/ai-engine.ts`

Only make minimal UI changes if needed to display the new tools in existing tool-call/tool-result sections.

## 7. Acceptance criteria

After this change, the following should work:

### Test 1

User asks:
“Figure out what this app is and summarize the architecture.”

Agent should:

* list files
* inspect package/config files
* use grep/find if needed
* read relevant files
* provide a grounded architecture summary

### Test 2

User asks:
“Add a small README section explaining how to run the app.”

Agent should:

* inspect repo structure
* read README/package files
* edit README
* run git_diff
* summarize changed file

### Test 3

User asks:
“Fix the TypeScript error.”

Agent should:

* run typecheck or inspect available scripts
* read the error
* grep/read relevant files
* edit the right file
* rerun typecheck if possible
* summarize result

### Test 4

User asks in plan mode:
“Plan how to add authentication.”

Agent should:

* inspect files
* create plan
* not modify files
* not run write tools

### Test 5

User asks:
“Search where workspace agent tokens are used.”

Agent should:

* use grep/find
* read relevant files
* explain data flow with file paths

## 8. Report back

After implementation, provide:

* files changed
* new endpoints added
* new tools added
* security controls added
* manual tests performed
* any limitations left for v0.3

## Current spec

All key decisions resolved. Implementation plan: (1) New tools target ai-tools.ts + tool-executor.ts only; (2) Search tools (grep, find_files) get new workspace-agent endpoints in a new search-ops.ts + server.ts routes; (3) Git tools (git_status, git_diff, git_log) get dedicated workspace-agent endpoints in new git-ops.ts + server.ts routes, exposed as first-class forge-ui tools via agent-client; (4) delete_file added as first-class tool in ai-tools.ts; (5) Agent prompt updated via both new DB migration 019 (UPDATEs agent rows) AND runtime override layer in ai-engine.ts; (6) Mode enforcement added server-side in tool-executor.ts by threading mode through ToolExecutionContext; (7) run_command output improved with timedOut and durationMs fields; (8) No frontend streaming changes — existing SSE path unchanged.

## Q&A history

Q: There are two parallel tool definition systems: ai-tools.ts (Zod schemas used by AIEngine + tool-executor.ts) and workspace-tools.ts (Vercel AI SDK `tool()` definitions). Which system should the new tools target?
A: ai-tools.ts + tool-executor.ts only — the path AIEngine actually uses today (workspace-tools.ts appears unused by the engine)

Q: Git operations can run via the existing `run_command` endpoint (e.g. `git status`, `git diff`) or as dedicated first-class workspace-agent endpoints. Dedicated endpoints give structured output and better security, but add more code. Which approach?
A: Hybrid — dedicated endpoints in workspace-agent for security, but expose them to forge-ui as first-class tools (not via run_command)

Q: Agent system prompts are currently seeded in DB migrations (agents table in db.ts). To ship the improved Developer prompt so it reaches existing deployments, which strategy?
A: Both — migration for the seed data + runtime layer that can override/extend for future flexibility

Q: The spec lists delete_file as a write tool for mode enforcement, but it doesn't exist in ai-tools.ts (only in workspace-tools.ts). Should we add it as a first-class tool in this milestone, or defer it?
A: Add it now — it's listed in the spec's mode enforcement matrix, and workspace-agent already has the endpoint
