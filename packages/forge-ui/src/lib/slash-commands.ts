/**
 * Slash command parser for the agentic chat Scrum board bridge.
 *
 * Parses slash commands from chat input and routes them to appropriate actions.
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type SlashCommand =
  | { type: "plan"; description: string }
  | { type: "ask" }
  | { type: "build" }
  | { type: "generate" }
  | { type: "compact" }
  | { type: "continue" }
  | { type: "execute"; targetType: "epic" | "story"; targetId: string }
  | { type: "pause" }
  | { type: "approve"; taskId?: string }
  | { type: "reject"; taskId?: string; reason?: string }
  | { type: "assign"; agent: string; taskId: string }
  | { type: "prioritize"; taskId: string; priority: number }
  | { type: "status" }
  | { type: "clear" }
  | { type: "unknown"; raw: string };

// ---------------------------------------------------------------------------
// Help metadata
// ---------------------------------------------------------------------------

export interface SlashCommandHelp {
  command: string;
  description: string;
  usage: string;
}

export const SLASH_COMMAND_HELP: SlashCommandHelp[] = [
  {
    command: "/plan",
    description: "Interactive planning mode — AI explores workspace, asks questions, builds a plan",
    usage: "/plan <description>",
  },
  {
    command: "/compact",
    description: "Force compaction of conversation history to save context space",
    usage: "/compact",
  },
  {
    command: "/continue",
    description: "Pick up the next task in priority order",
    usage: "/continue",
  },
  {
    command: "/execute",
    description: "Run an entire epic or story (all child tasks)",
    usage: "/execute <epic|story> <id>",
  },
  {
    command: "/pause",
    description: "Pause current execution",
    usage: "/pause",
  },
  {
    command: "/approve",
    description: "Approve current item (move from human_review to done)",
    usage: "/approve [taskId]",
  },
  {
    command: "/reject",
    description: "Reject and send back (move from human_review to to_do)",
    usage: "/reject [taskId] [reason]",
  },
  {
    command: "/assign",
    description: "Assign an agent to a task",
    usage: "/assign <agent> <taskId>",
  },
  {
    command: "/prioritize",
    description: "Reprioritize a task",
    usage: "/prioritize <taskId> <priority>",
  },
  {
    command: "/status",
    description: "Show board summary",
    usage: "/status",
  },
];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Returns `true` if `input` starts with `/` followed by a letter (a-z, A-Z).
 */
export function isSlashCommand(input: string): boolean {
  return /^\/[a-zA-Z]/.test(input.trim());
}

/**
 * Split an input string into the first token (the command) and all remaining
 * text (the argument portion).  Leading/trailing whitespace is ignored.
 */
function splitCommandAndArgs(input: string): { command: string; args: string[]; rest: string } {
  const trimmed = input.trim();
  const parts = trimmed.split(/\s+/);
  const command = parts[0]?.toLowerCase() ?? "";
  const args = parts.slice(1);
  // Everything after the command token, re-trimmed
  const rest = trimmed.slice(parts[0]?.length ?? 0).trim();
  return { command, args, rest };
}

// ---------------------------------------------------------------------------
// Parser
// ---------------------------------------------------------------------------

/**
 * Parse a chat input line and return the corresponding `SlashCommand`.
 *
 * Returns `null` when the input does not start with `/`.
 * Returns `{ type: "unknown", raw: input }` for unrecognised commands or
 * when required arguments are missing.
 */
export function parseSlashCommand(input: string): SlashCommand | null {
  if (!isSlashCommand(input)) {
    return null;
  }

  const { command, args, rest } = splitCommandAndArgs(input);

  switch (command) {
    // ---- mode switching -------------------------------------------------
    case "/plan":
      return { type: "plan", description: rest };

    case "/ask":
      return { type: "ask" };

    case "/build":
      return { type: "build" };

    case "/generate":
      return { type: "generate" };

    case "/clear":
      return { type: "clear" };

    // ---- compact --------------------------------------------------------
    case "/compact":
      return { type: "compact" };

    // ---- continue -------------------------------------------------------
    case "/continue":
      return { type: "continue" };

    // ---- execute --------------------------------------------------------
    case "/execute": {
      if (args.length < 2) {
        return { type: "unknown", raw: input };
      }
      const targetType = args[0]?.toLowerCase();
      if (targetType !== "epic" && targetType !== "story") {
        return { type: "unknown", raw: input };
      }
      return { type: "execute", targetType, targetId: args[1]! };
    }

    // ---- pause ----------------------------------------------------------
    case "/pause":
      return { type: "pause" };

    // ---- approve --------------------------------------------------------
    case "/approve":
      return { type: "approve", taskId: args[0] || undefined };

    // ---- reject ---------------------------------------------------------
    case "/reject": {
      const reason = args.length > 1 ? args.slice(1).join(" ") : undefined;
      return { type: "reject", taskId: args[0] || undefined, reason };
    }

    // ---- assign ---------------------------------------------------------
    case "/assign": {
      if (args.length < 2) {
        return { type: "unknown", raw: input };
      }
      return { type: "assign", agent: args[0]!, taskId: args[1]! };
    }

    // ---- prioritize -----------------------------------------------------
    case "/prioritize": {
      if (args.length < 2) {
        return { type: "unknown", raw: input };
      }
      const priority = parseInt(args[1]!, 10);
      return {
        type: "prioritize",
        taskId: args[0]!,
        priority: Number.isFinite(priority) ? priority : 0,
      };
    }

    // ---- status ---------------------------------------------------------
    case "/status":
      return { type: "status" };

    // ---- fallback -------------------------------------------------------
    default:
      return { type: "unknown", raw: input };
  }
}
