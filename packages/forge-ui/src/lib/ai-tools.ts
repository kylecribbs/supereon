import { z } from "zod";

// ── Tool parameter schemas ──

const createFileSchema = z.object({
  path: z.string().describe("File path relative to workspace root"),
  content: z.string().describe("File content to write"),
});

const editFileSchema = z.object({
  path: z.string().describe("File path relative to workspace root"),
  content: z
    .string()
    .optional()
    .describe("Full new file content (use for full replacement)"),
  search: z.string().optional().describe("Text to search for"),
  replace: z.string().optional().describe("Text to replace with"),
});

const readFileSchema = z.object({
  path: z.string().describe("File path relative to workspace root"),
});

const listFilesSchema = z.object({
  path: z
    .string()
    .optional()
    .describe("Directory path relative to workspace root (default: /)"),
});

const runCommandSchema = z.object({
  command: z.string().describe("Command to execute"),
  cwd: z.string().optional().describe("Working directory"),
  timeout: z.number().optional().describe("Timeout in seconds (default: 30)"),
});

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

const deploySchema = z.object({
  environment: z
    .enum(["dev", "staging", "production"])
    .describe("Target environment"),
  image: z.string().optional().describe("Container image to deploy"),
});

const runComplianceCheckSchema = z.object({
  scope: z
    .string()
    .optional()
    .describe("Specific controls to check (default: all)"),
});

const createCrdSchema = z.object({
  kind: z.enum([
    "App",
    "ForgeDeployment",
    "ModelRegistry",
    "SecretRequest",
    "ApprovalRequest",
    "AccessRequest",
  ]),
  manifest: z.string().describe("YAML or JSON manifest content"),
});

const updateMemorySchema = z.object({
  entries: z
    .array(
      z.object({
        key: z.string().describe("Unique key for this memory entry"),
        value: z.string().describe("The value/content to remember"),
        category: z
          .enum([
            "architecture",
            "decisions",
            "instructions",
            "constraints",
            "preferences",
            "general",
          ])
          .optional()
          .describe("Category for organizing this memory"),
      }),
    )
    .describe("Array of memory entries to create or update"),
});

const createPlanSchema = z.object({
  title: z.string().describe("Title for the plan"),
  description: z
    .string()
    .optional()
    .describe("Description of what the plan accomplishes"),
  steps: z
    .array(
      z.object({
        title: z.string().describe("Title of the step"),
        description: z.string().optional().describe("What this step does"),
        agent_slug: z
          .string()
          .optional()
          .describe("Which agent should execute this step (e.g., developer, reviewer)"),
      }),
    )
    .describe("Ordered list of steps to execute"),
});

const updatePlanStepSchema = z.object({
  plan_id: z.string().describe("ID of the plan"),
  step_id: z.string().describe("ID of the step to update"),
  status: z
    .enum(["completed", "failed"])
    .describe("New status for the step"),
  result_summary: z
    .string()
    .optional()
    .describe("Summary of what was accomplished or what went wrong"),
  file_changes: z
    .array(
      z.object({
        path: z.string(),
        action: z.enum(["create", "edit", "delete"]),
      }),
    )
    .optional()
    .describe("Files that were changed during this step"),
});

const spawnSubagentSchema = z.object({
  agent_slug: z
    .string()
    .describe("Slug of the sub-agent to spawn (e.g., 'planner', 'developer', 'reviewer', 'debugger')"),
  task: z
    .string()
    .describe("Clear description of the task to delegate to the sub-agent"),
  context: z
    .string()
    .optional()
    .describe("Additional context or instructions for the sub-agent"),
});

const delegateSchema = z.object({
  agent_slug: z
    .string()
    .describe("Slug of the agent to delegate work to"),
  task: z.string().describe("Description of what to accomplish"),
  files_to_read: z
    .array(z.string())
    .optional()
    .describe("List of file paths the sub-agent should read first"),
  auto_review: z
    .boolean()
    .optional()
    .describe("Whether to automatically review the sub-agent's output (default: true)"),
});

const askQuestionSchema = z.object({
  question: z.string().describe("The question to ask the user"),
  options: z
    .array(z.string())
    .describe("Predefined answer choices the user can select from. Always provide 2-5 concrete options."),
  context: z
    .string()
    .optional()
    .describe("Brief context explaining why you're asking this question"),
});

const writePlanDocSchema = z.object({
  path: z
    .string()
    .describe("File path RELATIVE to .plan/ folder (e.g. 'requirements.md', 'architecture.md'). Must end in .md"),
  content: z.string().describe("Markdown content for the plan document"),
});

const createScrumBoardSchema = z.object({
  epics: z
    .array(
      z.object({
        title: z.string().describe("Epic title"),
        description: z.string().optional().describe("Epic description"),
        stories: z
          .array(
            z.object({
              title: z.string().describe("Story title"),
              description: z.string().optional().describe("Story description"),
              agent_slug: z.string().optional().describe("Suggested agent for this story"),
              tasks: z
                .array(
                  z.object({
                    title: z.string().describe("Task title"),
                    description: z.string().optional().describe("Task description"),
                    agent_slug: z.string().optional().describe("Suggested agent"),
                    depends_on: z.array(z.string()).optional().describe("Titles of tasks this depends on"),
                  }),
                )
                .describe("Tasks within this story"),
            }),
          )
          .describe("Stories within this epic"),
      }),
    )
    .describe("Array of epics to create"),
});

const updateScrumTaskSchema = z.object({
  task_id: z.string().describe("ID of the task to update"),
  status: z
    .enum(["backlog", "to_do", "in_progress", "test", "human_review", "done"])
    .optional()
    .describe("New status for the task"),
  result_summary: z.string().optional().describe("Summary of what was done"),
  file_changes: z
    .array(
      z.object({
        path: z.string(),
        action: z.enum(["create", "edit", "delete"]),
      }),
    )
    .optional()
    .describe("Files changed"),
  output: z.string().optional().describe("Full output from execution"),
});

// ── Internal tool definition (with Zod schema) ──

interface AIToolDefinition {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: z.ZodTypeAny;
  };
}

const AI_TOOLS: AIToolDefinition[] = [
  {
    type: "function",
    function: {
      name: "create_file",
      description: "Create a new file in the workspace",
      parameters: createFileSchema,
    },
  },
  {
    type: "function",
    function: {
      name: "edit_file",
      description:
        "Edit an existing file in the workspace. Provide either a full replacement or a search/replace pair.",
      parameters: editFileSchema,
    },
  },
  {
    type: "function",
    function: {
      name: "read_file",
      description: "Read a file from the workspace",
      parameters: readFileSchema,
    },
  },
  {
    type: "function",
    function: {
      name: "list_files",
      description: "List files and directories in the workspace",
      parameters: listFilesSchema,
    },
  },
  {
    type: "function",
    function: {
      name: "run_command",
      description: "Execute a command in the workspace container",
      parameters: runCommandSchema,
    },
  },
  {
    type: "function",
    function: {
      name: "delete_file",
      description: "Delete a file from the workspace",
      parameters: deleteFileSchema,
    },
  },
  {
    type: "function",
    function: {
      name: "grep",
      description:
        "Search file contents in the workspace. Returns matching lines with file path and line number.",
      parameters: grepSchema,
    },
  },
  {
    type: "function",
    function: {
      name: "find_files",
      description:
        "Search for files by name or glob pattern in the workspace. Returns matching file paths with type and size.",
      parameters: findFilesSchema,
    },
  },
  {
    type: "function",
    function: {
      name: "git_status",
      description:
        "Get the current git status of the workspace. Returns branch, staged/unstaged/untracked files, and a summary.",
      parameters: gitStatusSchema,
    },
  },
  {
    type: "function",
    function: {
      name: "git_diff",
      description:
        "View git diff output. Optionally specify a file or request staged changes.",
      parameters: gitDiffSchema,
    },
  },
  {
    type: "function",
    function: {
      name: "git_log",
      description:
        "View recent git commits. Optionally filter by file or limit the number of commits.",
      parameters: gitLogSchema,
    },
  },
  {
    type: "function",
    function: {
      name: "deploy",
      description: "Deploy the application to a specific environment",
      parameters: deploySchema,
    },
  },
  {
    type: "function",
    function: {
      name: "run_compliance_check",
      description: "Run a compliance check for the workspace",
      parameters: runComplianceCheckSchema,
    },
  },
  {
    type: "function",
    function: {
      name: "create_crd",
      description:
        "Create a Kubernetes CRD manifest for the platform",
      parameters: createCrdSchema,
    },
  },
  {
    type: "function",
    function: {
      name: "update_memory",
      description:
        "Update the project's long-term memory bank. Use this to persist important decisions, architecture details, constraints, or instructions that should be remembered across sessions. Existing entries with the same key are updated.",
      parameters: updateMemorySchema,
    },
  },
  {
    type: "function",
    function: {
      name: "create_plan",
      description:
        "Create a structured implementation plan with ordered steps. Each step can be assigned to a specific agent. The plan is persisted and can be resumed across sessions. Use this when breaking down complex tasks.",
      parameters: createPlanSchema,
    },
  },
  {
    type: "function",
    function: {
      name: "update_plan_step",
      description:
        "Update the status of a plan step after completing or failing it. Includes a result summary and file changes for checkpoint tracking. This drives the plan's live progress.",
      parameters: updatePlanStepSchema,
    },
  },
  {
    type: "function",
    function: {
      name: "spawn_subagent",
      description:
        "Spawn a specialized sub-agent to handle a focused task. The sub-agent runs independently and returns its result. Use for delegating work like research, code review, testing, or focused implementation.",
      parameters: spawnSubagentSchema,
    },
  },
  {
    type: "function",
    function: {
      name: "delegate",
      description:
        "Delegate a complete task to a specialized agent. Unlike spawn_subagent, this includes automatic review of the delegated work and returns a summary with any issues found.",
      parameters: delegateSchema,
    },
  },
  {
    type: "function",
    function: {
      name: "create_scrum_board",
      description:
        "Create a scrum board with epics, stories, and tasks for organized project planning. Use this instead of create_plan for structured work breakdown. Returns the created board with all IDs.",
      parameters: createScrumBoardSchema,
    },
  },
  {
    type: "function",
    function: {
      name: "update_scrum_task",
      description:
        "Update a task on the scrum board — change status, add result summary, file changes, or output. Use this to mark tasks complete after implementation.",
      parameters: updateScrumTaskSchema,
    },
  },
  {
    type: "function",
    function: {
      name: "ask_question",
      description:
        "Ask the user a clarifying question with predefined options to choose from. The user can also type a custom answer. Use this during planning to gather requirements, confirm decisions, or clarify ambiguities. The question will be displayed prominently in a sidebar — do NOT also write the question as text in your response.",
      parameters: askQuestionSchema,
    },
  },
  {
    type: "function",
    function: {
      name: "write_plan_doc",
      description:
        "Write a plan document to the .plan/ folder. ONLY available in Plan mode. The path is relative to .plan/ and must be a .md file. Use this to save requirements, architecture notes, user stories, or any planning artifact.",
      parameters: writePlanDocSchema,
    },
  },
];

// ── Zod to JSON Schema (simple inline helper) ──

function isOptional(zodSchema: z.ZodTypeAny): boolean {
  return (
    zodSchema instanceof z.ZodOptional ||
    zodSchema instanceof z.ZodDefault
  );
}

function unwrapOptional(zodSchema: z.ZodTypeAny): z.ZodTypeAny {
  if (zodSchema instanceof z.ZodOptional) {
    return unwrapOptional(zodSchema._def.innerType);
  }
  if (zodSchema instanceof z.ZodDefault) {
    return unwrapOptional(zodSchema._def.innerType);
  }
  return zodSchema;
}

function zodToJsonSchema(
  zodSchema: z.ZodTypeAny,
): Record<string, unknown> {
  if (zodSchema instanceof z.ZodObject) {
    const properties: Record<string, unknown> = {};
    const required: string[] = [];
    const shape = zodSchema.shape as Record<string, z.ZodTypeAny>;
    for (const [key, value] of Object.entries(shape)) {
      if (isOptional(value)) {
        properties[key] = zodToJsonSchema(unwrapOptional(value));
      } else {
        required.push(key);
        properties[key] = zodToJsonSchema(value);
      }
    }
    return {
      type: "object",
      properties,
      ...(required.length > 0 ? { required } : {}),
    };
  }

  if (zodSchema instanceof z.ZodString) {
    const schema: Record<string, unknown> = { type: "string" };
    const desc = zodSchema._def.description;
    if (desc) schema.description = desc;
    return schema;
  }

  if (zodSchema instanceof z.ZodNumber) {
    const schema: Record<string, unknown> = { type: "number" };
    const desc = zodSchema._def.description;
    if (desc) schema.description = desc;
    return schema;
  }

  if (zodSchema instanceof z.ZodEnum) {
    const schema: Record<string, unknown> = {
      type: "string",
      enum: zodSchema._def.values,
    };
    const desc = zodSchema._def.description;
    if (desc) schema.description = desc;
    return schema;
  }

  if (zodSchema instanceof z.ZodOptional) {
    return zodToJsonSchema(zodSchema._def.innerType);
  }

  if (zodSchema instanceof z.ZodDefault) {
    return zodToJsonSchema(zodSchema._def.innerType);
  }

  if (zodSchema instanceof z.ZodNullable) {
    const inner = zodToJsonSchema(zodSchema._def.innerType);
    return { anyOf: [{ type: "null" }, inner] };
  }

  if (zodSchema instanceof z.ZodArray) {
    return {
      type: "array",
      items: zodToJsonSchema(zodSchema._def.type),
    };
  }

  return {};
}

// ── Agent Modes ──

export type AgentMode = "code" | "ask" | "plan" | "debug";

export const AGENT_MODE_CONFIG: Record<
  AgentMode,
  {
    name: string;
    description: string;
    tools: string[];
    systemPromptSuffix: string;
  }
> = {
  code: {
    name: "Code",
    description: "Full access to edit files, run commands, deploy",
    tools: [
      "create_file",
      "edit_file",
      "delete_file",
      "read_file",
      "list_files",
      "find_files",
      "grep",
      "git_status",
      "git_diff",
      "git_log",
      "run_command",
      "deploy",
      "run_compliance_check",
      "create_crd",
      "ask_question",
      "update_memory",
      "create_plan",
      "update_plan_step",
      "spawn_subagent",
      "delegate",
      "create_scrum_board",
      "update_scrum_task",
    ],
    systemPromptSuffix:
      "You are in CODE mode. You have full access to create, edit, and delete files, run commands, and deploy. Be thorough and implement complete solutions.",
  },
  ask: {
    name: "Ask",
    description: "Read-only — answers questions without modifying code",
    tools: [
      "read_file",
      "list_files",
      "find_files",
      "grep",
      "git_status",
      "git_diff",
      "git_log",
    ],
    systemPromptSuffix:
      "You are in ASK mode. You can only read files, search, and inspect git state. You MUST NOT create, edit, or delete any files. You MUST NOT run commands. Only explain and suggest.",
  },
  plan: {
    name: "Plan",
    description: "Gather requirements, ask questions, write plan docs to .plan/",
    tools: [
      "read_file",
      "list_files",
      "find_files",
      "grep",
      "git_status",
      "git_diff",
      "git_log",
      "ask_question",
      "write_plan_doc",
      "update_memory",
    ],
    systemPromptSuffix:
      "You are in PLAN MODE.\n\n" +
      "Your ONLY purpose is to gather requirements through INTERACTIVE QUESTIONS.\n\n" +
      "RULES (STRICTLY ENFORCED):\n" +
      "1. You MAY explore the workspace briefly (1-2 tool calls max) to understand what exists.\n" +
      "2. After exploring, you MUST call ask_question to gather requirements. Do NOT dump analysis text.\n" +
      "3. NEVER write long explanations or code analysis as plain text. If you have analysis, save it to .plan/ via write_plan_doc.\n" +
      "4. Ask ONE question at a time via ask_question, with 2-5 concrete options + the user can always type custom.\n" +
      "5. After each user answer, either ask the NEXT question or write notes to .plan/ via write_plan_doc.\n" +
      "6. When you have enough information, write a comprehensive plan to .plan/ and tell the user to say 'generate'.\n" +
      "7. Your text responses should be BRIEF (1-2 sentences) — context for your next question, not analysis dumps.\n",
  },
  debug: {
    name: "Debug",
    description: "Focus on error analysis, log reading, fix suggestions",
    tools: [
      "read_file",
      "list_files",
      "find_files",
      "grep",
      "git_status",
      "git_diff",
      "git_log",
      "run_command",
    ],
    systemPromptSuffix:
      "You are in DEBUG mode. Focus on analyzing errors, reading logs, and suggesting fixes. You can read files and run diagnostic commands, but MUST NOT edit files directly.",
  },
};

// ── Public API ──

/**
 * Returns tool definitions filtered by agent mode.
 * Falls back to all tools if mode is not specified.
 */
export function getToolDefinitions(mode?: AgentMode): Array<{
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}> {
  const modeConfig = mode ? AGENT_MODE_CONFIG[mode] : null;
  const allowedTools = modeConfig?.tools;

  const filteredTools = allowedTools
    ? AI_TOOLS.filter((tool) => allowedTools.includes(tool.function.name))
    : AI_TOOLS;

  return filteredTools.map((tool) => ({
    type: "function" as const,
    function: {
      name: tool.function.name,
      description: tool.function.description,
      parameters: zodToJsonSchema(tool.function.parameters),
    },
  }));
}

/**
 * Get the system prompt suffix for a given agent mode.
 */
export function getModeSystemPromptSuffix(mode: AgentMode): string {
  return AGENT_MODE_CONFIG[mode].systemPromptSuffix;
}
