import type { ToolDefinition, ToolCall, ToolResult } from "../types.js";
import type { Tool } from "./ToolTypes.js";

/**
 * ToolRegistry — single source of truth for available tools.
 */
export class ToolRegistry {
  private tools: Map<string, Tool> = new Map();

  register(tool: Tool): void {
    this.tools.set(tool.definition.name, tool);
  }

  get(name: string): Tool | undefined {
    return this.tools.get(name);
  }

  async execute(call: ToolCall): Promise<ToolResult> {
    const tool = this.tools.get(call.toolName);
    if (!tool) {
      return {
        callId: call.id,
        toolName: call.toolName,
        output: "",
        success: false,
        error: `Tool not found: ${call.toolName}`,
      };
    }
    return tool.execute(call);
  }

  listDefinitions(): ToolDefinition[] {
    return Array.from(this.tools.values()).map((t) => t.definition);
  }

  has(name: string): boolean {
    return this.tools.has(name);
  }

  size(): number {
    return this.tools.size;
  }
}
