---
sessionID: ses_18e4c3190ffeUca8RXiQ0d4UpI
baseMessageCount: 0
updatedAt: 2026-05-29T05:37:40.416Z
---

# I would like to revamp our chat bot feature and functionality. Currently it does decent at sending a prompt and it responding, but this is not very agentic like. Our goal when building this was to take what opencode did and build upon it. We want the same foundations that they have built except it needs to be web native rather than localized. We want to be able to do plugin installs, define agents, sub agents, skills, etc. Have to agaentically build applications. For example, prompt in plan mode and it loops/cycles through the requirements, builds them, and then prompts the user for uqestions, this back and forth kind of questioning. Currently it has 1 session and if the page restarts or we go somewhere else and navigate back, its gone... forever.. This needs to be stored and cached in some way. We need to be able to continue the conversation and understand context that we are feeding it. Have compactions and save off timelines or history. Self update its memory bank to remember corefunctionality (this would be a cool thing to prompt purposely.. like lets have a conversation about what i need you to rememebr). It needs to have pre-injected context that we can configure easily based on the different resources we connect (today we allow it to connect a database and we need to be able to associate a database with a workspace) and it will know that anything that requires persistent storage it will use that database and never attempt to try and use anything else

## Current spec

SecureAI Forge agentic chat revamp — full architecture decided (10 decisions covering persistence, SDK strategy, .particles folder, tool/skill hierarchy, plan-mode flow, sub-agents, tiered memory, checkpoint execution, split-pane UI, hybrid compaction). Moving into implementation planning: build phasing and error recovery are the remaining high-value decisions before execution begins.

## Q&A history

Q: Sessions are already persisted in PostgreSQL (`ai_sessions.messages` JSONB) but aren't being loaded back on page navigation. How should conversation history and context be managed going forward?
A: Hybrid: PG for active session messages + a memory bank table for long-term compact knowledge that persists across sessions. I also think it needs a compaction method that it stores for a session in a different table. That way it does not need to keep the storage forever.

Q: The `@opencode-ai/sdk` is in package.json but not actually imported anywhere. Should this revamp build on that SDK as the foundation for agent orchestration, or continue extending your own `ai-engine.ts` / `subagent-orchestrator.ts`?
A: Keep your own ai-engine.ts and extend it to match opencode's patterns (agents, subagents, skills, plan-mode) without the SDK dependency

Q: When a user prompts in 'plan mode', how should the agentic loop behave? This determines the core orchestration flow.
A: LLM reads and undersand anything that is in the project -> starts genereating a plan - > asks questions several times (iterates until it believes it has all questions completed) -> has other smart sub agents to ask and research -> generates full plan and puts it in .particles folder.... THis particles folder is where we store all kinds of instructions to go and do and work on, it can also be used for memory context. This folder can also be synced with the platform to store it in memory

Q: For pre-injected context from connected resources (e.g., 'use this database for all persistence'), where should this wiring live and how should it be configured?
A: Agent-level tool attachments: Resources are registered as tools. Similiar to skills except tools are used for the agent to know what kind of capabilities it can use. IT should always know that it can ONLY use the tools specified and to NEVER create anything new besides the web application

Q: What should live inside the `.particles` folder and how should it be structured? This becomes the project's 'brain' that agents read from and write to.
A: particles folder is ONLY used for storing objectives and goals, everything else like memory, agents, tools, skills, subagents, etc all live on the platform

Q: You've clarified tools are capability boundaries (what an agent CAN do). How do skills and agents relate to tools? This defines the whole plugin architecture.
A: Tools will be things that come from the platform, like if we have capabilities to connect to k8, postgres, nodejs, etc, those are teh tools that are created. Skills are capabilities on how it can interactive and use tools.

Q: You mentioned wanting a 'conversation about what I need you to remember' to purposely update the memory bank. How should memory updates be triggered and managed?
A: Tiered memory: Short-term (session-scoped, auto-compacted), long-term (explicitly saved facts/rules the user curates), and project-level (`.particles` goals that persist across all sessions for that workspace)

Q: Once a plan is generated and stored in `.particles`, how does execution work — especially across page reloads or new sessions?
A: Checkpoint-based: Agent executes plan steps in-sequence, writing checkpoints back to `.particles` after each step. On resume (new session), agent reads last checkpoint and continues. User can review/modify plan between steps

Q: How should sub-agents be defined and spawned? The orchestrator already has `subagent-orchestrator.ts` — what's the model for when and how sub-agents are dispatched?
A: Hybrid: A core set of pre-defined agent types for common tasks, plus the ability for users to define custom agents on the platform with specific tool/skill assignments and system prompts

Q: When a new tool (e.g., 'connect to Redis') needs to be added to the platform, what's the installation flow?
A: Admin-configured: Platform admins register tools via a config panel/API — tool schema, connection params, capabilities. Available immediately to all workspaces that enable it

Q: How should the user see and interact with an active plan in the UI? This affects whether you're building a chat-only experience or a richer workspace view.
A: Split-pane: Chat on one side, a dedicated plan/task panel on the other showing a live step-by-step checklist with status indicators, file changes, and the ability to click into any step for details

Q: For short-term (session-scoped) auto-compaction, when should it trigger? This directly affects token costs and context quality.
A: Hybrid: Token threshold as the hard trigger, but also compact at natural breakpoints (plan step done, sub-agent returns). Best of both but more complex to implement.
