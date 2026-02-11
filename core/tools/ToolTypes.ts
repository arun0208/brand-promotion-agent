import type { ToolDefinition, ToolCall, ToolResult } from "../types.js";

/**
 * Tool — the interface every tool must implement.
 */
export interface Tool {
  definition: ToolDefinition;
  execute(call: ToolCall): Promise<ToolResult>;
}
