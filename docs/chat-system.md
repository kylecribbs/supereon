# Forge AI Chat System Documentation

## Overview

The Forge AI Chat is a **custom ReAct agent** (Reasoning + Acting) that runs inside your workspace container. It is **NOT** OpenCode — it uses the LLM directly via the configured AI provider with tool-calling capabilities.

## Architecture

```
Browser → forge-ui API → LLM Provider (direct)
                    ↓
            Workspace Agent (for tool execution)
```

### Components

| Component | Role |
|-----------|------|
| **Chat UI** | React component with xterm.js-style interface |
| **Chat API** | `/api/workspaces/[id]/chat/completions` — ReAct agent loop |
| **LLM Provider** | Direct connection to your AI model (e.g., "coding" model at `host.docker.internal:8081`) |
| **Workspace Agent** | HTTP API inside workspace pod for file/command execution |

## How It Works

### 1. User Sends Message

```
POST /api/workspaces/[id]/chat/completions
{
  "model": "coding",
  "messages": [
    {"role": "user", "content": "List files in my workspace"}
  ]
}
```

### 2. Agent Loop (ReAct Pattern)

The API implements a ReAct (Reasoning + Acting) loop:

1. **Send to LLM with tools**: The conversation is sent to the LLM with a list of available tools
2. **LLM decides**: The LLM either responds directly OR requests tool calls
3. **Execute tools**: If tool calls are requested, the API executes them via the workspace agent
4. **Send results back**: Tool results are sent back to the LLM
5. **Final response**: The LLM provides a helpful summary

### 3. Available Tools

| Tool | Description | Example |
|------|-------------|---------|
| `read_file` | Read file contents | `read_file("README.md")` |
| `list_directory` | List files/folders | `list_directory(".")` |
| `run_command` | Execute shell command | `run_command("ls -la")` |
| `write_file` | Create/edit file | `write_file("hello.txt", "content")` |

### 4. Tool Execution

Tools are executed via the **workspace agent HTTP API**:
- **Files**: `GET /files?path=...`, `GET /files/content?path=...`, `PUT /files/content?path=...`
- **Commands**: `POST /execute` with `{command, args, cwd}`

## Model Configuration

The chat uses the **active AI provider** from Settings:

- **Provider URL**: `http://host.docker.internal:8081/v1` (or configured provider)
- **Model**: `"coding"` (or whatever model the provider serves)
- **API Key**: From provider configuration (optional for local models)

## System Prompt

```
You are Forge AI, an expert software development assistant running inside 
a workspace container. You have access to the workspace file system and can 
execute commands.

When the user asks you to:
- Look at files → use read_file or list_directory
- Run commands → use run_command
- Edit code → use write_file
- Check the environment → use run_command

Always use tools when you need to interact with the workspace. 
Do not guess file contents or directory structures.
```

## Response Format

### Direct Response
```json
{
  "role": "assistant",
  "content": "Here's what I found...",
  "tool_calls": []
}
```

### Tool-Using Response
```json
{
  "role": "assistant",
  "content": "Let me check that for you...",
  "tool_calls": [
    {"name": "list_directory", "arguments": "{\"path\": \"/workspace\"}"}
  ]
}
```

## Streaming vs Non-Streaming

**Current implementation**: Non-streaming (waits for full response)

**Why**: The ReAct agent requires multiple LLM calls (initial + tool results), making SSE streaming complex. Each tool call requires a round-trip to the LLM.

**Future improvement**: Streaming could be added by:
1. Streaming the initial LLM response
2. Showing "tool call" indicators in real-time
3. Streaming the final response after tool execution

## Differences from OpenCode

| Feature | Forge Chat | OpenCode |
|---------|-----------|----------|
| **Type** | Custom ReAct agent | AI CLI tool |
| **Model** | Direct LLM API | Uses its own model configuration |
| **Tools** | File ops, commands | File ops, commands, web search |
| **UI** | Web chat panel | Terminal-based |
| **Streaming** | No (full response) | Yes (real-time) |
| **Workspace** | Direct container access | Same container |

## Troubleshooting

### "No AI provider configured"
- Go to Settings → AI Providers
- Add a provider with URL and API key
- Mark it as active

### "Workspace agent not running"
- Start the workspace from the dashboard
- The workspace agent must be running for tool execution

### Model returns XML instead of tool calls
- The API has a fallback parser for XML-style tool calls
- Some models output `<tool_call>` XML instead of structured JSON
- The parser extracts the tool calls and executes them normally
