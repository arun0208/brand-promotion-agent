import type { LLMMessage, LLMResponse, ToolDefinition } from "../../core/types.js";

/**
 * LLMClient — provider-agnostic interface.
 * All providers implement this minimal contract.
 */
export interface LLMClient {
  chat(messages: LLMMessage[], tools?: ToolDefinition[]): Promise<LLMResponse>;
  chatStream?(messages: LLMMessage[], tools?: ToolDefinition[]): AsyncIterable<string>;
}
