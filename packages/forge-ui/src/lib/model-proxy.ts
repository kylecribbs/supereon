// Client for the platform's model-proxy service
// In cluster: http://model-proxy.shared-services:8080/v1/
// In dev: http://localhost:8081/v1/ (or configurable)

const MODEL_PROXY_URL =
  process.env.MODEL_PROXY_URL ?? "http://localhost:8081/v1";

export interface ChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  tool_call_id?: string;
  tool_calls?: Array<{
    id: string;
    type: "function";
    function: { name: string; arguments: string };
  }>;
}

export interface ChatCompletionOptions {
  model: string;
  messages: ChatMessage[];
  temperature?: number;
  max_tokens?: number;
  stream?: boolean;
  tools?: Array<{
    type: "function";
    function: {
      name: string;
      description: string;
      parameters: Record<string, unknown>;
    };
  }>;
}

export interface ChatCompletionChunk {
  id: string;
  object: "chat.completion.chunk";
  created: number;
  model: string;
  choices: Array<{
    index: number;
    delta: {
      role?: string;
      content?: string;
      tool_calls?: Array<{
        index: number;
        id?: string;
        type: "function";
        function: { name?: string; arguments?: string };
      }>;
    };
    finish_reason: string | null;
  }>;
}

export async function* streamChatCompletion(
  options: ChatCompletionOptions,
  authToken?: string,
): AsyncGenerator<ChatCompletionChunk> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (authToken) {
    headers["Authorization"] = `Bearer ${authToken}`;
  }

  const response = await fetch(`${MODEL_PROXY_URL}/chat/completions`, {
    method: "POST",
    headers,
    body: JSON.stringify({ ...options, stream: true }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(
      `model-proxy error ${response.status}: ${errorText}`,
    );
  }

  const reader = response.body?.getReader();
  if (!reader) throw new Error("No response body");

  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed === "data: [DONE]") continue;
        if (!trimmed.startsWith("data: ")) continue;

        try {
          const chunk: ChatCompletionChunk = JSON.parse(trimmed.slice(6));
          yield chunk;
        } catch {
          // Skip malformed chunks
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
}

export async function listModels(authToken?: string) {
  const headers: Record<string, string> = {};
  if (authToken) {
    headers["Authorization"] = `Bearer ${authToken}`;
  }

  const response = await fetch(`${MODEL_PROXY_URL}/models`, { headers });
  if (!response.ok) {
    throw new Error(`Failed to list models: ${response.status}`);
  }
  return response.json();
}

export async function chatCompletion(
  options: ChatCompletionOptions,
  authToken?: string,
) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (authToken) {
    headers["Authorization"] = `Bearer ${authToken}`;
  }

  const response = await fetch(`${MODEL_PROXY_URL}/chat/completions`, {
    method: "POST",
    headers,
    body: JSON.stringify({ ...options, stream: false }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(
      `model-proxy error ${response.status}: ${errorText}`,
    );
  }

  return response.json();
}

// ── Direct Provider Streaming ──

/**
 * Stream chat completion directly to a configured AI provider.
 * This uses the provider's native API format (bypassing model-proxy).
 */
export async function* streamToProvider(
  provider: {
    provider_type: string;
    api_url: string;
    api_key_encrypted: string | null;
  },
  options: ChatCompletionOptions,
): AsyncGenerator<ChatCompletionChunk> {
  // Normalize the API URL based on provider type
  let url: string;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  switch (provider.provider_type) {
    case "openai":
    case "openrouter":
      url = `${provider.api_url}/chat/completions`;
      if (provider.api_key_encrypted) {
        headers["Authorization"] = `Bearer ${provider.api_key_encrypted}`;
      }
      break;
    case "anthropic":
      url = `${provider.api_url}/messages`;
      if (provider.api_key_encrypted) {
        headers["x-api-key"] = provider.api_key_encrypted;
      }
      headers["anthropic-version"] = "2023-06-01";
      break;
    case "ollama":
      url = `${provider.api_url}/chat/completions`;
      break;
    default:
      url = `${provider.api_url}/chat/completions`;
      if (provider.api_key_encrypted) {
        headers["Authorization"] = `Bearer ${provider.api_key_encrypted}`;
      }
  }

  // Build the request body — for Anthropic, convert formats
  let body: string;
  if (provider.provider_type === "anthropic") {
    body = JSON.stringify(buildAnthropicRequest(options));
  } else {
    body = JSON.stringify({ ...options, stream: true });
  }

  const response = await fetch(url, {
    method: "POST",
    headers,
    body,
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Provider error ${response.status}: ${errorText}`);
  }

  // For Anthropic, convert their SSE format to OpenAI format
  if (provider.provider_type === "anthropic") {
    yield* streamAnthropicToOpenAI(response);
    return;
  }

  // For OpenAI-compatible providers (OpenAI, Ollama, OpenRouter, etc.)
  const reader = response.body?.getReader();
  if (!reader) throw new Error("No response body");

  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed === "data: [DONE]") continue;
        if (!trimmed.startsWith("data: ")) continue;

        try {
          const chunk: ChatCompletionChunk = JSON.parse(trimmed.slice(6));
          yield chunk;
        } catch {
          // Skip malformed chunks
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
}

// ── Anthropic format conversion ──

/**
 * Convert OpenAI-format chat completion options to Anthropic API request body.
 */
function buildAnthropicRequest(options: ChatCompletionOptions): Record<string, unknown> {
  const systemMessage = options.messages.find(m => m.role === "system")?.content;
  const nonSystemMessages = options.messages.filter(m => m.role !== "system");

  // Convert messages
  const anthropicMessages: Array<{ role: "user" | "assistant"; content: string | Array<Record<string, unknown>> }> = [];
  
  for (const msg of nonSystemMessages) {
    if (msg.role === "tool") {
      // Tool result — attach as tool_result to the previous assistant message's content
      const lastAssistant = anthropicMessages.length > 0 && anthropicMessages[anthropicMessages.length - 1]?.role === "assistant"
        ? anthropicMessages[anthropicMessages.length - 1]
        : null;

      const toolResult = {
        type: "tool_result",
        tool_use_id: msg.tool_call_id ?? "",
        content: msg.content,
      };

      if (lastAssistant && Array.isArray(lastAssistant.content)) {
        // Append tool_result as a separate user message (Anthropic expects tool_results in user turn)
        anthropicMessages.push({
          role: "user",
          content: [toolResult],
        });
      } else {
        anthropicMessages.push({
          role: "user",
          content: [toolResult],
        });
      }
    } else if (msg.role === "assistant") {
      const content: Array<Record<string, unknown>> = [];
      if (msg.content) {
        content.push({ type: "text", text: msg.content });
      }
      if (msg.tool_calls) {
        for (const tc of msg.tool_calls) {
          content.push({
            type: "tool_use",
            id: tc.id,
            name: tc.function.name,
            input: JSON.parse(tc.function.arguments || "{}"),
          });
        }
      }
      if (content.length > 0) {
        anthropicMessages.push({ role: "assistant", content });
      }
    } else {
      // User message
      anthropicMessages.push({ role: "user", content: msg.content });
    }
  }

  // Convert tools
  const anthropicTools = options.tools?.map(t => ({
    name: t.function.name,
    description: t.function.description,
    input_schema: t.function.parameters,
  }));

  const body: Record<string, unknown> = {
    model: options.model,
    messages: anthropicMessages,
    max_tokens: options.max_tokens ?? 4096,
    stream: true,
  };
  if (systemMessage) body.system = systemMessage;
  if (options.temperature !== undefined) body.temperature = options.temperature;
  if (anthropicTools && anthropicTools.length > 0) body.tools = anthropicTools;

  return body;
}

/**
 * Convert Anthropic SSE stream to OpenAI ChatCompletionChunk format.
 * Handles content_block_delta (text), tool_use content blocks, and message_stop.
 */
async function* streamAnthropicToOpenAI(response: Response): AsyncGenerator<ChatCompletionChunk> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("No response body");

  const decoder = new TextDecoder();
  let buffer = "";
  const id = `chatcmpl-${Date.now()}`;
  let toolCallIndex = 0;
  let currentToolId = "";
  let currentToolName = "";
  let currentToolArgs = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data: ")) continue;
        const data = trimmed.slice(6);

        try {
          const event = JSON.parse(data);

          if (event.type === "content_block_delta") {
            // Text delta
            if (event.delta?.type === "text_delta") {
              yield {
                id,
                object: "chat.completion.chunk",
                created: Math.floor(Date.now() / 1000),
                model: event.model ?? "claude",
                choices: [{
                  index: 0,
                  delta: { content: event.delta?.text ?? "" },
                  finish_reason: null,
                }],
              };
            }
            // Tool use input JSON delta
            else if (event.delta?.type === "input_json_delta") {
              currentToolArgs += event.delta?.partial_json ?? "";
              yield {
                id,
                object: "chat.completion.chunk",
                created: Math.floor(Date.now() / 1000),
                model: event.model ?? "claude",
                choices: [{
                  index: 0,
                  delta: {
                    tool_calls: [{
                      index: toolCallIndex - 1,
                      type: "function" as const,
                      function: { arguments: event.delta?.partial_json ?? "" },
                    }],
                  },
                  finish_reason: null,
                }],
              };
            }
          }
          // Tool use start
          else if (event.type === "content_block_start" && event.content_block?.type === "tool_use") {
            currentToolId = event.content_block.id;
            currentToolName = event.content_block.name;
            currentToolArgs = "";
            const idx = toolCallIndex++;
            yield {
              id,
              object: "chat.completion.chunk",
              created: Math.floor(Date.now() / 1000),
              model: event.model ?? "claude",
              choices: [{
                index: 0,
                delta: {
                  tool_calls: [{
                    index: idx,
                    id: currentToolId,
                    type: "function",
                    function: { name: currentToolName, arguments: "" },
                  }],
                },
                finish_reason: null,
              }],
            };
          }
          // Content block stop — finalize tool call
          else if (event.type === "content_block_stop") {
            // Tool call args are already accumulated via deltas
          }
          else if (event.type === "message_delta" && event.delta?.stop_reason) {
            yield {
              id,
              object: "chat.completion.chunk",
              created: Math.floor(Date.now() / 1000),
              model: event.model ?? "claude",
              choices: [{
                index: 0,
                delta: {},
                finish_reason: event.delta.stop_reason === "tool_use" ? "tool_calls" : "stop",
              }],
            };
          }
          else if (event.type === "message_stop") {
            // Already handled by message_delta stop_reason
          }
          // Skip other event types (message_start, ping, etc.)
        } catch {
          // Skip malformed events
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
}

/**
 * Convert OpenAI-format messages to Anthropic API format.
 */
export function openAIToAnthropicMessages(
  messages: ChatMessage[],
  systemPrompt?: string,
): { system?: string; messages: Array<{ role: "user" | "assistant"; content: string }> } {
  const result: Array<{ role: "user" | "assistant"; content: string }> = [];

  for (const msg of messages) {
    if (msg.role === "system") continue; // System goes separately
    if (msg.role === "tool") continue; // Tools not supported in Anthropic format yet

    const role = msg.role === "assistant" ? "assistant" as const : "user" as const;

    // Merge consecutive same-role messages
    const last = result[result.length - 1];
    if (last && last.role === role) {
      last.content += "\n\n" + msg.content;
    } else {
      result.push({ role, content: msg.content });
    }
  }

  return {
    system: systemPrompt ?? messages.find(m => m.role === "system")?.content,
    messages: result,
  };
}

/**
 * Make a chat completion request to the Anthropic API (non-streaming).
 */
export async function anthropicChatCompletion(
  provider: { api_url: string; api_key_encrypted: string | null },
  messages: ChatMessage[],
  model: string,
  options?: { temperature?: number; max_tokens?: number; tools?: unknown[] },
): Promise<Response> {
  const converted = openAIToAnthropicMessages(messages);

  const body: Record<string, unknown> = {
    model,
    messages: converted.messages,
    max_tokens: options?.max_tokens ?? 4096,
    stream: false,
  };
  if (converted.system) body.system = converted.system;
  if (options?.temperature !== undefined) body.temperature = options.temperature;

  return fetch(`${provider.api_url}/messages`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": provider.api_key_encrypted ?? "",
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify(body),
  });
}
