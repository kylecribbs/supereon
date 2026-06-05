/**
 * Slash Command Registry
 *
 * Central, extensible registry of all slash commands. Each entry includes
 * metadata for both the parser (slash-commands.ts) and the autocomplete UI.
 *
 * To add a new command:
 * 1. Add an entry to SLASH_COMMANDS below
 * 2. If it needs custom backend handling, add a case in:
 *    - stream/route.ts (for SSE-streamed commands)
 *    - scrum-engine.ts (for scrum/board commands)
 *    - ai-engine.ts (for AI-routed commands)
 *
 * Categories:
 * - "mode"      — mode switching (plan/ask/build)
 * - "planning"  — plan creation, execution, review
 * - "scrum"     — board and task management
 * - "system"    — compaction, status, utility
 */

export type SlashCommandCategory = "mode" | "planning" | "scrum" | "system";

export interface SlashCommandDef {
  /** The command including the leading slash, e.g. "/plan" */
  command: string;
  /** Short description shown in the autocomplete menu */
  description: string;
  /** Usage hint, e.g. "/plan <description>" */
  usage?: string;
  /** Category for grouping in the menu */
  category: SlashCommandCategory;
  /** Lucide icon name for the menu */
  icon: string;
  /** Alternative spellings (without slash) */
  aliases?: string[];
  /** Whether this command accepts free-text arguments */
  hasArgs?: boolean;
  /** Sort weight (lower = higher priority in menu) */
  sortWeight?: number;
}

export const SLASH_COMMANDS: SlashCommandDef[] = [
  // ── Mode switching ──
  {
    command: "/plan",
    description: "Switch to Plan mode — gather requirements, write to .plan/",
    usage: "/plan [description]",
    category: "mode",
    icon: "ClipboardList",
    hasArgs: true,
    sortWeight: 10,
  },
  {
    command: "/ask",
    description: "Switch to Ask mode — read-only Q&A about the codebase",
    category: "mode",
    icon: "HelpCircle",
    sortWeight: 11,
  },
  {
    command: "/build",
    description: "Switch to Build mode — full access to edit and deploy",
    category: "mode",
    icon: "Hammer",
    sortWeight: 12,
  },
  {
    command: "/generate",
    description: "Generate features, stories & tasks from the current plan",
    category: "planning",
    icon: "Sparkles",
    sortWeight: 20,
  },

  // ── Planning ──
  {
    command: "/continue",
    description: "Resume plan execution from last checkpoint",
    category: "planning",
    icon: "Play",
    sortWeight: 21,
  },
  {
    command: "/pause",
    description: "Pause the active plan execution",
    category: "planning",
    icon: "Pause",
    sortWeight: 22,
  },
  {
    command: "/execute",
    description: "Execute a specific plan step or task",
    usage: "/execute <step-id>",
    category: "planning",
    icon: "Zap",
    hasArgs: true,
    sortWeight: 23,
  },
  {
    command: "/status",
    description: "Show current plan status and progress",
    category: "planning",
    icon: "Activity",
    sortWeight: 24,
  },
  {
    command: "/approve",
    description: "Approve the current step or review item",
    category: "planning",
    icon: "CheckCircle",
    sortWeight: 25,
  },
  {
    command: "/reject",
    description: "Reject the current step or review item",
    category: "planning",
    icon: "XCircle",
    sortWeight: 26,
  },

  // ── Scrum ──
  {
    command: "/prioritize",
    description: "Reorder or prioritize tasks",
    category: "scrum",
    icon: "ArrowUp",
    sortWeight: 30,
  },
  {
    command: "/assign",
    description: "Assign a task to an agent",
    usage: "/assign <task> <agent>",
    category: "scrum",
    icon: "UserPlus",
    hasArgs: true,
    sortWeight: 31,
  },

  // ── System ──
  {
    command: "/compact",
    description: "Compact conversation history to free context",
    category: "system",
    icon: "Minimize2",
    sortWeight: 40,
  },
  {
    command: "/clear",
    description: "Start a new conversation",
    category: "system",
    icon: "RotateCcw",
    sortWeight: 41,
  },
];

/** Quick lookup by command string (including slash) */
export const SLASH_COMMAND_MAP = new Map(
  SLASH_COMMANDS.map((c) => [c.command, c]),
);

/**
 * Filter commands by typed input (without leading slash yet applied).
 * Returns sorted matches — exact prefix matches first, then fuzzy.
 */
export function filterSlashCommands(input: string): SlashCommandDef[] {
  const query = input.toLowerCase().replace(/^\//, "");

  if (!query) {
    return [...SLASH_COMMANDS].sort((a, b) => (a.sortWeight ?? 99) - (b.sortWeight ?? 99));
  }

  const exact: SlashCommandDef[] = [];
  const prefix: SlashCommandDef[] = [];
  const fuzzy: SlashCommandDef[] = [];

  for (const cmd of SLASH_COMMANDS) {
    const name = cmd.command.toLowerCase();
    const desc = cmd.description.toLowerCase();
    const aliases = cmd.aliases?.map((a) => a.toLowerCase()) ?? [];

    if (name === `/${query}` || aliases.includes(query)) {
      exact.push(cmd);
    } else if (name.startsWith(`/${query}`) || aliases.some((a) => a.startsWith(query))) {
      prefix.push(cmd);
    } else if (desc.includes(query) || name.includes(query)) {
      fuzzy.push(cmd);
    }
  }

  return [...exact, ...prefix, ...fuzzy].sort(
    (a, b) => (a.sortWeight ?? 99) - (b.sortWeight ?? 99),
  );
}
