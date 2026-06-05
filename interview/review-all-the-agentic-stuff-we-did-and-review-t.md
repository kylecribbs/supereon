---
sessionID: ses_18dd528a6ffef7FSwgoF0I6y8j
baseMessageCount: 0
updatedAt: 2026-05-29T05:45:00.000Z
---

# review all the agentic stuff we did and review the agentic agentic-chat-bot-revamp in the interview folder. Most of this has been implemented but i am very unhappy with the results for the UI. I cannot switch between agents, the plan thingy it created as a side bar doesn't work. I think a better alternative is to create a scrum methodoloy with features, stories, tasks, epics, etc. If it can write all that and it can use that same scrum type work to accomplish tasks within the tool. I want to emphasize the UI sucks

## Current spec

### Overview
Complete agentic chat UI revamp replacing the broken plan sidebar with a scrum-based work management system. The chat remains the central interaction point, but the surrounding orchestration UI is rebuilt around a scrum board model.

### Hierarchy
- **3-level**: Epic → Story → Task
- Stored in PostgreSQL (new tables for epics, stories, tasks)
- `.particles` folder is retired

### Board Views
- Full dedicated scrum board page with **tab toggle** between:
  - **Kanban** — columns by status, cards are stories/tasks
  - **Tree/list** — collapsible hierarchy (Epic → Stories → Tasks) with status badges

### Status Lifecycle
```
Backlog → To Do → In Progress → Test → Human Review → Done
```
- **Test**: AI runs automated tests (unit/integration)
- **Human Review**: Gate — human must move to Done, or can send back to To Do
- AI auto-promotes through Test if tests pass

### Layout
- **Hybrid**: Inline task drawer in chat + full board page
- **Inline panel**: Collapsible drawer in chat, always available via toggle
  - Click-to-focus: clicking a task on the board highlights it in the inline panel
  - AI continues its current work unless explicitly reassigned
  - Shows compact status card with task title, current step, spinner
  - "View Details" expands to show full output

### Agent Model
- **Auto-suggest**: Each task/story type implies the right agent (implementation → code agent, research → ask agent, etc.)
- **User override**: Shown as a badge on each task card
- Replaces the current broken agent-selector dropdown

### Board Control (Shared)
- AI generates and executes tasks
- Users can manually add, edit, reorder, and prioritize at any time
- Both AI and user are contributors to the board

### Generation Flow (Incremental)
1. User prompts (e.g., "build me a user auth system")
2. AI generates **epics** first
3. User confirms/revises epics
4. AI breaks epics into **stories**
5. User confirms/revises stories
6. AI breaks stories into **tasks** with inferred dependencies
7. Board is populated and ready for execution

### Execution Model
- **Fully parallel**: Any task can run concurrently as long as there are no dependencies
- **Dependencies**: AI-inferred on generation, users can add/remove/override
- Execution shows compact status cards with expandable details in chat

### Slash Commands (Chat → Board Bridge)
Chat is just a chat session. Slash commands bridge it to the scrum board:
- `/plan` — generate board from prompt
- `/continue` — pick up next task in priority order
- `/execute <epic|story>` — run an entire epic or story
- `/pause` — pause current execution
- `/approve` — approve current item
- `/reject` — reject and send back
- `/assign <agent>` — assign agent to task
- `/prioritize <task>` — reprioritize a task
- `/status` — show board summary

### Testing
- AI runs automated tests first (unit/integration)
- If tests pass → auto-promote to Human Review
- Human manually reviews before Done

### Implementation Approach
- **Incremental refactor** — keep working parts (chat messages, input, session sidebar)
- Replace plan-panel with scrum components
- Build new dedicated board page

## Q&A history

Q: Sessions are already persisted in PostgreSQL but aren't being loaded back. How should conversation history be managed?
A: Hybrid: PG for active session messages + a memory bank table for long-term compact knowledge + compaction stored in separate table.

Q: Should this revamp build on the @opencode-ai/sdk or extend the own ai-engine.ts?
A: Keep your own ai-engine.ts and extend it to match opencode's patterns.

Q: How should plan mode behave?
A: LLM reads project → generates plan → asks questions iteratively → sub-agents research → generates full plan in .particles folder. (Now replaced by scrum board model.)

Q: For pre-injected context from connected resources, where should wiring live?
A: Agent-level tool attachments. Resources registered as tools. Agent only uses specified tools.

Q: What should live in .particles?
A: Objectives and goals only. (Now retired — replaced by PostgreSQL scrum tables.)

Q: How do tools, skills, and agents relate?
A: Tools = platform capabilities (k8s, postgres, nodejs). Skills = how to interact with and use tools.

Q: How should memory updates be triggered?
A: Tiered: short-term (session, auto-compacted), long-term (explicitly saved facts), project-level (goals across sessions).

Q: How does plan execution work across reloads?
A: Checkpoint-based execution with resume capability. (Now handled via scrum board status persistence.)

Q: How should sub-agents be defined?
A: Hybrid: pre-defined agent types for common tasks + user-defined custom agents with specific tool/skill assignments.

Q: How are new tools added?
A: Admin-configured via config panel/API.

Q: How should users see active plans in UI?
A: Split-pane. (Now replaced by scrum board + collapsible inline drawer.)

Q: When should auto-compaction trigger?
A: Hybrid: token threshold + natural breakpoints.

Q: Should scrum board be separate page or embedded in chat?
A: Hybrid — quick inline panel in chat for active task, full board accessible via separate page.

Q: With scrum model, what replaces agent modes?
A: Both — auto-suggest agent per task type with user override, shown as badge on task cards.

Q: How deep should the scrum hierarchy be?
A: 3-level: Epic → Story → Task (skip features).

Q: How should AI populate the board from a prompt?
A: Incrementally — starts with epics, user confirms, then breaks down into stories/tasks progressively.

Q: What does the user see during execution?
A: Compact status card — task title, current step, spinner, with 'View Details' expandable.

Q: Can users manually manage the board?
A: Shared — AI generates and executes, users can manually add/edit/reorder/prioritize at any time.

Q: What statuses should tasks flow through?
A: Backlog → To Do → In Progress → Test → Human Review → Done. Human Review is a gate.

Q: What happens when clicking a different task on the board?
A: Click to focus — highlights task in inline panel, AI continues current work unless explicitly reassigned.

Q: Where does scrum data persist?
A: PostgreSQL only — new tables for epics/stories/tasks. .particles retired.

Q: Can tasks run in parallel?
A: Fully parallel — any task can run concurrently as long as there are no dependencies.

Q: How are dependencies defined?
A: Both — AI infers on generation, users can add/remove/override.

Q: Rewrite or extend existing components?
A: Incremental refactor — keep working parts (chat messages, input, session sidebar), replace plan-panel with scrum components.

Q: How do chat sessions relate to scrum items?
A: Chat is just chat. /commands bridge it to the board (/continue picks next task by priority, /execute runs epic/story).

Q: How does the Test status work?
A: Both — AI runs automated tests first, then human does manual review before Done.

Q: What slash commands should exist?
A: Full control: /plan, /continue, /execute, /pause, /approve, /reject, /assign, /prioritize, /status.

Q: Should inline panel always be visible?
A: Collapsible — always available as a tab/drawer the user can toggle open or closed.
