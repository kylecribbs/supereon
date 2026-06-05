/**
 * Tests for request/response format transformers.
 * All functions are pure — no mocking needed.
 */
import {
  toOpenAIFormat,
  fromOpenAIResponse,
  toOpenAIEmbeddingFormat,
  fromOpenAIEmbeddingResponse,
  toAnthropicFormat,
  fromAnthropicResponse,
  toOllamaFormat,
  fromOllamaResponse,
  toOllamaEmbeddingFormat,
  fromOllamaEmbeddingResponse,
  toBedrockClaudeFormat,
  fromBedrockClaudeResponse,
  toBedrockTitanFormat,
  fromBedrockTitanResponse,
} from "./transform.js";
import type { ChatCompletionRequest, ChatMessage } from "@forge/shared";

const sampleMessages: ChatMessage[] = [
  { role: "system", content: "You are helpful." },
  { role: "user", content: "Hello!" },
];

const sampleRequest: ChatCompletionRequest = {
  model: "gpt-4",
  messages: sampleMessages,
  temperature: 0.5,
  maxTokens: 2048,
  topP: 0.9,
  stream: false,
};

// ---------------------------------------------------------------------------
// OpenAI
// ---------------------------------------------------------------------------
describe("toOpenAIFormat", () => {
  it("transforms request to OpenAI chat completions format", () => {
    const result = toOpenAIFormat(sampleRequest);
    expect(result.model).toBe("gpt-4");
    expect(result.messages).toEqual([
      { role: "system", content: "You are helpful." },
      { role: "user", content: "Hello!" },
    ]);
    expect(result.temperature).toBe(0.5);
    expect(result.max_tokens).toBe(2048);
    expect(result.top_p).toBe(0.9);
    expect(result.stream).toBe(false);
  });

  it("uses default values when optional fields are missing", () => {
    const minimal: ChatCompletionRequest = {
      model: "gpt-4",
      messages: [{ role: "user", content: "Hi" }],
    };
    const result = toOpenAIFormat(minimal);
    expect(result.temperature).toBe(0.7);
    expect(result.max_tokens).toBe(1024);
    expect(result.top_p).toBe(1);
    expect(result.stream).toBe(false);
  });
});

describe("fromOpenAIResponse", () => {
  it("transforms OpenAI response to internal format", () => {
    const data = {
      id: "chatcmpl-abc123",
      model: "gpt-4",
      choices: [
        {
          index: 0,
          message: { role: "assistant", content: "Hello! How can I help?" },
          finish_reason: "stop",
        },
      ],
      usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
    };
    const result = fromOpenAIResponse(data);
    expect(result.id).toBe("chatcmpl-abc123");
    expect(result.content).toBe("Hello! How can I help?");
    expect(result.model).toBe("gpt-4");
    expect(result.provider).toBe("openai");
    expect(result.promptTokens).toBe(10);
    expect(result.completionTokens).toBe(5);
    expect(result.totalTokens).toBe(15);
    expect(result.finishReason).toBe("stop");
  });

  it("handles missing fields gracefully", () => {
    const result = fromOpenAIResponse({});
    expect(result.id).toBe("unknown");
    expect(result.content).toBe("");
    expect(result.model).toBe("unknown");
    expect(result.promptTokens).toBe(0);
  });
});

describe("toOpenAIEmbeddingFormat", () => {
  it("transforms string input", () => {
    const result = toOpenAIEmbeddingFormat("Hello world", "text-embedding-ada-002");
    expect(result.model).toBe("text-embedding-ada-002");
    expect(result.input).toBe("Hello world");
  });

  it("transforms array input", () => {
    const result = toOpenAIEmbeddingFormat(["Hello", "world"], "text-embedding-ada-002");
    expect(result.input).toEqual(["Hello", "world"]);
  });
});

describe("fromOpenAIEmbeddingResponse", () => {
  it("transforms embedding response", () => {
    const data = {
      model: "text-embedding-ada-002",
      data: [{ embedding: [0.1, 0.2, 0.3] }, { embedding: [0.4, 0.5, 0.6] }],
      usage: { prompt_tokens: 5, total_tokens: 5 },
    };
    const result = fromOpenAIEmbeddingResponse(data);
    expect(result.model).toBe("text-embedding-ada-002");
    expect(result.embeddings).toEqual([[0.1, 0.2, 0.3], [0.4, 0.5, 0.6]]);
    expect(result.promptTokens).toBe(5);
    expect(result.totalTokens).toBe(5);
  });

  it("handles empty data", () => {
    const result = fromOpenAIEmbeddingResponse({});
    expect(result.embeddings).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Anthropic
// ---------------------------------------------------------------------------
describe("toAnthropicFormat", () => {
  it("transforms request to Anthropic Messages format", () => {
    const result = toAnthropicFormat(sampleRequest);
    // System message should be extracted
    expect(result.model).toBe("gpt-4");
    expect(result.messages).toEqual([
      { role: "user", content: "Hello!" },
    ]);
    expect(result.system).toBe("You are helpful.");
    expect(result.max_tokens).toBe(2048);
    expect(result.temperature).toBe(0.5);
    expect(result.top_p).toBe(0.9);
  });

  it("maps assistant role correctly", () => {
    const req: ChatCompletionRequest = {
      model: "claude-3",
      messages: [
        { role: "user", content: "Hi" },
        { role: "assistant", content: "Hello" },
      ],
    };
    const result = toAnthropicFormat(req);
    expect(result.messages).toEqual([
      { role: "user", content: "Hi" },
      { role: "assistant", content: "Hello" },
    ]);
  });

  it("omits system when no system message", () => {
    const req: ChatCompletionRequest = {
      model: "claude-3",
      messages: [{ role: "user", content: "Hi" }],
    };
    const result = toAnthropicFormat(req);
    expect(result.system).toBeUndefined();
  });

  it("omits temperature if undefined", () => {
    const result = toAnthropicFormat({
      model: "claude-3",
      messages: [{ role: "user", content: "Hi" }],
    });
    expect(result.temperature).toBeUndefined();
  });
});

describe("fromAnthropicResponse", () => {
  it("transforms Anthropic response to internal format", () => {
    const data = {
      id: "msg_abc123",
      model: "claude-3-opus",
      content: [
        { type: "text", text: "Hello there!" },
      ],
      usage: { input_tokens: 10, output_tokens: 5 },
      stop_reason: "end_turn",
    };
    const result = fromAnthropicResponse(data);
    expect(result.id).toBe("msg_abc123");
    expect(result.content).toBe("Hello there!");
    expect(result.model).toBe("claude-3-opus");
    expect(result.provider).toBe("anthropic");
    expect(result.promptTokens).toBe(10);
    expect(result.completionTokens).toBe(5);
    expect(result.totalTokens).toBe(15);
    expect(result.finishReason).toBe("end_turn");
  });

  it("joins multiple text blocks", () => {
    const data = {
      content: [
        { type: "text", text: "First part." },
        { type: "text", text: "Second part." },
      ],
    };
    const result = fromAnthropicResponse(data);
    expect(result.content).toBe("First part.\nSecond part.");
  });

  it("handles missing fields gracefully", () => {
    const result = fromAnthropicResponse({});
    expect(result.id).toBe("unknown");
    expect(result.content).toBe("");
  });
});

// ---------------------------------------------------------------------------
// Ollama
// ---------------------------------------------------------------------------
describe("toOllamaFormat", () => {
  it("transforms request to Ollama chat format", () => {
    const result = toOllamaFormat(sampleRequest);
    expect(result.model).toBe("gpt-4");
    expect(result.messages).toEqual([
      { role: "system", content: "You are helpful." },
      { role: "user", content: "Hello!" },
    ]);
    expect(result.options).toEqual({
      temperature: 0.5,
      top_p: 0.9,
      num_predict: 2048,
    });
    expect(result.stream).toBe(false);
  });

  it("uses defaults when fields are missing", () => {
    const minimal: ChatCompletionRequest = {
      model: "llama3",
      messages: [{ role: "user", content: "Hi" }],
    };
    const result = toOllamaFormat(minimal);
    expect(result.options.temperature).toBe(0.7);
    expect(result.options.top_p).toBe(1);
    expect(result.options.num_predict).toBe(1024);
    expect(result.stream).toBe(false);
  });
});

describe("fromOllamaResponse", () => {
  it("transforms Ollama response to internal format", () => {
    const data = {
      model: "llama3",
      created_at: "2024-01-01T00:00:00Z",
      message: { role: "assistant", content: "Hello!" },
      prompt_eval_count: 10,
      eval_count: 5,
      done: true,
    };
    const result = fromOllamaResponse(data);
    expect(result.content).toBe("Hello!");
    expect(result.model).toBe("llama3");
    expect(result.provider).toBe("ollama");
    expect(result.promptTokens).toBe(10);
    expect(result.completionTokens).toBe(5);
    expect(result.totalTokens).toBe(15);
    expect(result.finishReason).toBe("stop");
  });

  it("sets finishReason to incomplete when done is false", () => {
    const result = fromOllamaResponse({ done: false });
    expect(result.finishReason).toBe("incomplete");
  });
});

describe("toOllamaEmbeddingFormat", () => {
  it("wraps string input in array", () => {
    const result = toOllamaEmbeddingFormat("Hello", "nomic-embed-text");
    expect(result.input).toEqual(["Hello"]);
  });

  it("passes through array input", () => {
    const result = toOllamaEmbeddingFormat(["A", "B"], "nomic-embed-text");
    expect(result.input).toEqual(["A", "B"]);
  });
});

describe("fromOllamaEmbeddingResponse", () => {
  it("transforms embedding response", () => {
    const data = {
      embeddings: [[0.1, 0.2]],
      model: "nomic-embed-text",
      prompt_eval_count: 5,
    };
    const result = fromOllamaEmbeddingResponse(data);
    expect(result.embeddings).toEqual([[0.1, 0.2]]);
    expect(result.model).toBe("nomic-embed-text");
    expect(result.promptTokens).toBe(5);
  });
});

// ---------------------------------------------------------------------------
// AWS Bedrock — Claude
// ---------------------------------------------------------------------------
describe("toBedrockClaudeFormat", () => {
  it("delegates to toAnthropicFormat", () => {
    const result = toBedrockClaudeFormat(sampleRequest);
    expect(result.model).toBe("gpt-4");
    expect(result.messages).toEqual([{ role: "user", content: "Hello!" }]);
    expect(result.system).toBe("You are helpful.");
  });
});

describe("fromBedrockClaudeResponse", () => {
  it("delegates to fromAnthropicResponse", () => {
    const data = {
      id: "bedrock-msg",
      model: "claude-3-opus",
      content: [{ type: "text", text: "Hi!" }],
    };
    const result = fromBedrockClaudeResponse(data);
    expect(result.provider).toBe("anthropic");
    expect(result.content).toBe("Hi!");
  });
});

// ---------------------------------------------------------------------------
// AWS Bedrock — Titan
// ---------------------------------------------------------------------------
describe("toBedrockTitanFormat", () => {
  it("transforms request to Titan format", () => {
    const result = toBedrockTitanFormat({
      model: "titan-express",
      messages: [
        { role: "system", content: "Be helpful." },
        { role: "user", content: "Hello!" },
      ],
      temperature: 0.3,
      topP: 0.8,
      maxTokens: 500,
    });
    expect(result.inputText).toContain("[SYSTEM]: Be helpful.");
    expect(result.inputText).toContain("[USER]: Hello!");
    expect(result.textGenerationConfig.temperature).toBe(0.3);
    expect(result.textGenerationConfig.topP).toBe(0.8);
    expect(result.textGenerationConfig.maxTokenCount).toBe(500);
    expect(result.textGenerationConfig.stopSequences).toEqual([]);
  });

  it("uses defaults for optional fields", () => {
    const minimal: ChatCompletionRequest = {
      model: "titan-express",
      messages: [{ role: "user", content: "Hi" }],
    };
    const result = toBedrockTitanFormat(minimal);
    expect(result.textGenerationConfig.temperature).toBe(0.7);
    expect(result.textGenerationConfig.topP).toBe(1);
    expect(result.textGenerationConfig.maxTokenCount).toBe(1024);
  });
});

describe("fromBedrockTitanResponse", () => {
  it("transforms Titan response to internal format", () => {
    const data = {
      results: [
        {
          outputText: "Hello!",
          inputTokenCount: 10,
          outputTokenCount: 5,
          completionReason: "FINISH",
        },
      ],
    };
    const result = fromBedrockTitanResponse(data);
    expect(result.content).toBe("Hello!");
    expect(result.model).toBe("amazon.titan-text-express-v1");
    expect(result.provider).toBe("aws_bedrock");
    expect(result.promptTokens).toBe(10);
    expect(result.completionTokens).toBe(5);
    expect(result.totalTokens).toBe(15);
    expect(result.finishReason).toBe("FINISH");
  });

  it("handles empty results", () => {
    const result = fromBedrockTitanResponse({});
    expect(result.content).toBe("");
    expect(result.promptTokens).toBe(0);
  });
});
