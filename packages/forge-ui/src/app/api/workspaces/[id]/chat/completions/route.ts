import { queryOne } from "@/lib/db";
import { getCurrentUserId, errorResponse } from "@/lib/api-helpers";
import { getAgentClient } from "@/lib/agent-client";

interface ToolDefinition {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: {
      type: "object";
      properties: Record<string, unknown>;
      required: string[];
    };
  };
}

interface ToolCall {
  id: string;
  type: "function";
  function: {
    name: string;
    arguments: string;
  };
}

const TOOLS: ToolDefinition[] = [
  {
    type: "function",
    function: {
      name: "read_file",
      description: "Read the contents of a file in the workspace",
      parameters: {
        type: "object",
        properties: {
          path: {
            type: "string",
            description: "Relative path to the file from workspace root",
          },
        },
        required: ["path"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_directory",
      description: "List files and directories in a given path",
      parameters: {
        type: "object",
        properties: {
          path: {
            type: "string",
            description: "Relative path to the directory (default: '.')",
          },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "run_command",
      description: "Execute a shell command in the workspace",
      parameters: {
        type: "object",
        properties: {
          command: {
            type: "string",
            description: "The shell command to execute",
          },
        },
        required: ["command"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "write_file",
      description: "Write content to a file in the workspace (creates or overwrites)",
      parameters: {
        type: "object",
        properties: {
          path: {
            type: "string",
            description: "Relative path to the file",
          },
          content: {
            type: "string",
            description: "The content to write",
          },
        },
        required: ["path", "content"],
      },
    },
  },
];

/**
 * Parse XML-style tool calls from plain-text model output.
 * Some models emit <tool_call>...</tool_call> instead of structured tool_calls.
 */
function parseXmlToolCalls(content: string): ToolCall[] | null {
  const toolCalls: ToolCall[] = [];
  const toolCallRegex =
    /<tool_call>\s*<function=([^>]+)>\s*((?:<parameter=[^>]+>[^]*?<\/parameter>\s*)*)\s*<\/function>\s*<\/tool_call>/g;

  let match: RegExpExecArray | null;
  while ((match = toolCallRegex.exec(content)) !== null) {
    const functionName = match[1] ?? "";
    const paramsBlock = match[2] ?? "";
    const args: Record<string, string> = {};

    const paramRegex = /<parameter=([^>]+)>([^]*?)<\/parameter>/g;
    let paramMatch: RegExpExecArray | null;
    while ((paramMatch = paramRegex.exec(paramsBlock)) !== null) {
      args[paramMatch[1]!] = (paramMatch[2] ?? "").trim();
    }

    toolCalls.push({
      id: `call_${Math.random().toString(36).slice(2)}`,
      type: "function",
      function: {
        name: functionName,
        arguments: JSON.stringify(args),
      },
    });
  }

  return toolCalls.length > 0 ? toolCalls : null;
}

const SYSTEM_PROMPT = `You are Forge AI, an expert software development assistant with access to workspace tools.

Available tools:
- read_file(path): Read file contents
- list_directory(path?): List files in a directory
- run_command(command): Execute a shell command
- write_file(path, content): Write to a file

When you need to use a tool, respond with structured tool_calls. After receiving tool results, provide a helpful summary.`;

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const userId = await getCurrentUserId();
  if (!userId) return errorResponse("Unauthorized", 401);

  const { id } = await params;

  // Check workspace access
  const workspace = await queryOne<{
    id: string;
    owner_id: string;
    slug: string;
  }>(
    "SELECT id, owner_id, slug FROM forge_ui.workspaces WHERE id = $1",
    [id],
  );
  if (!workspace) return errorResponse("Workspace not found", 404);
  if (workspace.owner_id !== userId) {
    const member = await queryOne<{ workspace_id: string }>(
      "SELECT workspace_id FROM forge_ui.workspace_members WHERE workspace_id = $1 AND user_id = $2",
      [id, userId],
    );
    if (!member) return errorResponse("Forbidden", 403);
  }

  // Get active AI provider
  const provider = await queryOne<{
    api_url: string;
    api_key_encrypted: string | null;
    provider_type: string;
    config: Record<string, unknown> | null;
  }>(
    "SELECT api_url, api_key_encrypted, provider_type, config FROM forge_ui.ai_providers WHERE is_active = true LIMIT 1",
  );
  if (!provider)
    return errorResponse(
      "No AI provider configured. Go to Settings > AI Providers.",
      503,
    );

  // Get workspace agent client
  const agent = await getAgentClient(id);
  if (!agent) {
    return errorResponse(
      "Workspace agent is not running. Start the workspace first.",
      503,
    );
  }

  const body = await request.json();
  const messages = body.messages ?? [];

  // Build conversation with system prompt
  const conversation = [
    { role: "system", content: SYSTEM_PROMPT },
    ...messages,
  ];

  // Step 1: Send to LLM with tools
  const llmRes = await fetch(`${provider.api_url}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(provider.api_key_encrypted
        ? { Authorization: `Bearer ${provider.api_key_encrypted}` }
        : {}),
    },
    body: JSON.stringify({
      model: body.model ?? "coding",
      messages: conversation,
      tools: TOOLS,
      stream: false,
    }),
  });

  if (!llmRes.ok) {
    const err = await llmRes.text();
    return errorResponse(`Provider error: ${err}`, llmRes.status);
  }

  const llmData = await llmRes.json();
  const choice = llmData.choices?.[0];
  const message = choice?.message;

  // Try structured tool_calls first, then fall back to XML-style parsing
  let toolCalls: ToolCall[] | null = message?.tool_calls ?? null;
  if (!toolCalls && message?.content) {
    toolCalls = parseXmlToolCalls(message.content);
  }

  // If no tool calls, return directly
  if (!toolCalls || toolCalls.length === 0) {
    return Response.json({
      role: message?.role ?? "assistant",
      content: message?.content ?? "",
      tool_calls: [],
    });
  }

  // Step 2: Execute tool calls
  const toolResults: { role: string; content: string; tool_call_id: string }[] =
    [];

  for (const toolCall of toolCalls) {
    const { name, arguments: argsStr } = toolCall.function;
    let args: Record<string, unknown>;
    try {
      args = JSON.parse(argsStr);
    } catch {
      toolResults.push({
        role: "tool",
        content: `Error: Invalid arguments JSON for ${name}`,
        tool_call_id: toolCall.id,
      });
      continue;
    }

    let result: string;
    try {
      switch (name) {
        case "read_file": {
          const content = await agent.readFile(args.path as string);
          result = `File contents of ${args.path}:\n\n${content}`;
          break;
        }
        case "list_directory": {
          const files = await agent.listFiles((args.path as string) || ".");
          result = `Directory listing of ${args.path || "."}:\n\n${files
            .map((f) => `${f.type === "directory" ? "📁" : "📄"} ${f.name} (${f.size} bytes)`)
            .join("\n")}`;
          break;
        }
        case "run_command": {
          const execResult = await agent.execute("sh", [
            "-c",
            args.command as string,
          ]);
          result = `Command: ${args.command}\nExit code: ${execResult.exitCode}\n\nstdout:\n${execResult.stdout}\n\nstderr:\n${execResult.stderr}`;
          break;
        }
        case "write_file": {
          await agent.writeFile(args.path as string, args.content as string);
          result = `Successfully wrote to ${args.path}`;
          break;
        }
        default:
          result = `Error: Unknown tool ${name}`;
      }
    } catch (err) {
      result = `Error executing ${name}: ${err instanceof Error ? err.message : String(err)}`;
    }

    toolResults.push({
      role: "tool",
      content: result,
      tool_call_id: toolCall.id,
    });
  }

  // Step 3: Send tool results back to LLM
  const finalConversation = [
    ...conversation,
    message,
    ...toolResults,
  ];

  const finalRes = await fetch(`${provider.api_url}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(provider.api_key_encrypted
        ? { Authorization: `Bearer ${provider.api_key_encrypted}` }
        : {}),
    },
    body: JSON.stringify({
      model: body.model ?? "coding",
      messages: finalConversation,
      stream: false,
    }),
  });

  if (!finalRes.ok) {
    const err = await finalRes.text();
    return errorResponse(`Provider error: ${err}`, finalRes.status);
  }

  const finalData = await finalRes.json();
  const finalMessage = finalData.choices?.[0]?.message;

  return Response.json({
    role: finalMessage?.role ?? "assistant",
    content: finalMessage?.content ?? "",
    tool_calls: toolCalls.map((tc) => ({
      name: tc.function.name,
      arguments: tc.function.arguments,
    })),
  });
}
