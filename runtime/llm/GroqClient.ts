import Groq from "groq-sdk";
import type { LLMClient } from "./LLMClient.js";
import type {
  LLMMessage,
  LLMResponse,
  LLMToolCall,
  LLMClientOptions,
  ToolDefinition,
} from "../../core/types.js";

/**
 * Groq LLM client — ultra-fast inference.
 * API-compatible with OpenAI format.
 */
export class GroqClient implements LLMClient {
  private client: Groq;
  private model: string;
  private maxTokens: number;
  private temperature: number;

  constructor(options: LLMClientOptions) {
    this.client = new Groq({
      apiKey: options.apiKey,
    });
    this.model = options.model;
    this.maxTokens = options.maxTokens ?? 4096;
    this.temperature = options.temperature ?? 0.7;
  }

  async chat(messages: LLMMessage[], tools?: ToolDefinition[]): Promise<LLMResponse> {
    const groqMessages = messages.map((m) => this.toGroqMessage(m));
    const groqTools = tools?.length ? tools.map((t) => this.toGroqTool(t)) : undefined;

    const response = await this.client.chat.completions.create({
      model: this.model,
      messages: groqMessages as unknown as Groq.Chat.Completions.ChatCompletionMessageParam[],
      tools: groqTools,
      max_tokens: this.maxTokens,
      temperature: this.temperature,
    });

    const choice = response.choices[0];
    if (!choice) {
      return {
        content: null,
        toolCalls: [],
        finishReason: "error",
      };
    }

    const toolCalls: LLMToolCall[] = (choice.message.tool_calls ?? []).map((tc) => ({
      id: tc.id,
      name: tc.function.name,
      arguments: tc.function.arguments,
    }));

    let finishReason: LLMResponse["finishReason"] = "stop";
    if (choice.finish_reason === "tool_calls") finishReason = "tool_calls";
    else if (choice.finish_reason === "length") finishReason = "length";
    else if (toolCalls.length > 0) finishReason = "tool_calls";

    return {
      content: choice.message.content,
      toolCalls,
      finishReason,
      usage: response.usage
        ? {
            promptTokens: response.usage.prompt_tokens,
            completionTokens: response.usage.completion_tokens,
          }
        : undefined,
    };
  }

  private toGroqMessage(msg: LLMMessage): Record<string, unknown> {
    if (msg.role === "tool") {
      return {
        role: "tool",
        content: msg.content,
        tool_call_id: msg.toolCallId ?? "unknown",
      };
    }

    if (msg.role === "assistant" && msg.toolCalls?.length) {
      return {
        role: "assistant",
        content: msg.content || null,
        tool_calls: msg.toolCalls.map((tc) => ({
          id: tc.id,
          type: "function" as const,
          function: { name: tc.name, arguments: tc.arguments },
        })),
      };
    }

    return { role: msg.role, content: msg.content };
  }

  private toGroqTool(tool: ToolDefinition): Groq.Chat.Completions.ChatCompletionTool {
    const properties: Record<string, unknown> = {};
    const required: string[] = [];

    for (const [name, param] of Object.entries(tool.parameters)) {
      properties[name] = {
        type: param.type,
        description: param.description,
      };
      if (param.required) required.push(name);
    }

    return {
      type: "function",
      function: {
        name: tool.name,
        description: tool.description,
        parameters: {
          type: "object",
          properties,
          required,
        },
      },
    };
  }
}
