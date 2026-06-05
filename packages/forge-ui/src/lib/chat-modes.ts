/**
 * Chat Mode Definitions
 *
 * Central source of truth for all chat modes. Each mode defines:
 * - Which tools the AI can use (enforced at tool-definition level + runtime guard)
 * - The system prompt suffix that shapes AI behavior
 * - UI metadata (label, description, color, icon)
 *
 * To add a new mode:
 * 1. Add it to ChatMode union type
 * 2. Add its definition to CHAT_MODES
 * 3. Ensure the corresponding AgentMode exists in ai-tools.ts
 */

import type { AgentMode } from "@/lib/ai-tools";

export type ChatMode = "plan" | "ask" | "build";

export interface ChatModeDef {
  mode: ChatMode;
  label: string;
  description: string;
  agentMode: AgentMode;
  color: {
    bg: string;
    text: string;
    border: string;
    activeBg: string;
    activeText: string;
    activeBorder: string;
  };
  icon: string; // lucide icon name
  /** Shown in the system prompt to tell the AI what mode it's in */
  systemPromptSuffix: string;
  /** Whether this mode can write files */
  canWrite: boolean;
  /** Whether this mode can run commands */
  canExecute: boolean;
}

export const CHAT_MODES: Record<ChatMode, ChatModeDef> = {
  plan: {
    mode: "plan",
    label: "Plan",
    description: "Gather requirements, ask questions, write to .plan/ folder",
    agentMode: "plan",
    color: {
      bg: "bg-purple-50 dark:bg-purple-950/30",
      text: "text-purple-700 dark:text-purple-300",
      border: "border-purple-200 dark:border-purple-800",
      activeBg: "bg-purple-600",
      activeText: "text-white",
      activeBorder: "border-purple-600",
    },
    icon: "ClipboardList",
    systemPromptSuffix:
      "You are in PLAN MODE. Your ONLY job is to:\n" +
      "1. Explore the workspace (read files, search code, check git)\n" +
      "2. Ask clarifying questions using the ask_question tool (with 2-5 concrete options)\n" +
      "3. Write plan documents to the .plan/ folder using the write_plan_doc tool\n\n" +
      "STRICT RULES:\n" +
      "- You MUST NOT create, edit, or delete any files outside the .plan/ folder\n" +
      "- You MUST NOT run any commands\n" +
      "- All plan documents must be markdown (.md) files in the .plan/ directory\n" +
      "- Use ask_question to gather requirements — never write questions as plain text\n" +
      "- Iterate: explore → ask questions → refine → write plan docs → ask more questions\n" +
      "- When the plan is complete, tell the user to say 'generate' to create tasks\n",
    canWrite: false,
    canExecute: false,
  },
  ask: {
    mode: "ask",
    label: "Ask",
    description: "Read-only Q&A about the codebase",
    agentMode: "ask",
    color: {
      bg: "bg-blue-50 dark:bg-blue-950/30",
      text: "text-blue-700 dark:text-blue-300",
      border: "border-blue-200 dark:border-blue-800",
      activeBg: "bg-blue-600",
      activeText: "text-white",
      activeBorder: "border-blue-600",
    },
    icon: "HelpCircle",
    systemPromptSuffix:
      "You are in ASK mode. You can read files, search code, and inspect git state, " +
      "but you MUST NOT create, edit, or delete any files or run any commands. " +
      "Answer questions about the codebase clearly and thoroughly. " +
      "When referencing code, include file paths and relevant snippets.",
    canWrite: false,
    canExecute: false,
  },
  build: {
    mode: "build",
    label: "Build",
    description: "Full access — edit files, run commands, deploy",
    agentMode: "code",
    color: {
      bg: "bg-green-50 dark:bg-green-950/30",
      text: "text-green-700 dark:text-green-300",
      border: "border-green-200 dark:border-green-800",
      activeBg: "bg-green-600",
      activeText: "text-white",
      activeBorder: "border-green-600",
    },
    icon: "Hammer",
    systemPromptSuffix:
      "You are in BUILD mode. You have full access to create, edit, and delete files, " +
      "run commands, and deploy. Be thorough and implement complete solutions.",
    canWrite: true,
    canExecute: true,
  },
};

export const DEFAULT_MODE: ChatMode = "build";

/**
 * Get a mode definition safely, falling back to build mode.
 */
export function getChatMode(mode: string | undefined | null): ChatModeDef {
  if (mode && mode in CHAT_MODES) return CHAT_MODES[mode as ChatMode];
  return CHAT_MODES.build;
}
