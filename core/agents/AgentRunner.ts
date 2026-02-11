import type {
  LLMMessage,
  LLMResponse,
  ToolCall,
  ToolResult,
  AgentStep,
  AgentRunResult,
  ToolDefinition,
} from "../types.js";
import { AgentState } from "./AgentState.js";
import { createAgentResult } from "./AgentResult.js";

/**
 * AgentRunner — the reasoning engine.
 *
 * Builds prompts, calls the LLM, handles tool loops.
 * Does NOT execute tools or write memory directly.
 * The agent requests — the Gateway decides.
 */

export interface AgentDeps {
  callLLM: (messages: LLMMessage[], tools: ToolDefinition[]) => Promise<LLMResponse>;
  executeTool: (call: ToolCall) => Promise<ToolResult>;
  getPrompt: () => LLMMessage[];
  getTools: () => ToolDefinition[];
  onStep?: (step: AgentStep) => void;
}

export class AgentRunner {
  private deps: AgentDeps;

  constructor(deps: AgentDeps) {
    this.deps = deps;
  }

  async run(sessionId: string): Promise<AgentRunResult> {
    const state = new AgentState(sessionId);
    const messages = this.deps.getPrompt();
    const tools = this.deps.getTools();

    while (!state.isFinished && !state.isOverLimit) {
      const response = await this.deps.callLLM(messages, tools);

      const llmStep: AgentStep = {
        type: "llm_call",
        content: response.content ?? "",
        timestamp: Date.now(),
      };
      state.addStep(llmStep);
      this.deps.onStep?.(llmStep);

      // If no tool calls → final answer
      if (response.toolCalls.length === 0) {
        state.finish();
        return createAgentResult(
          sessionId,
          response.content ?? "(no response)",
          state.currentSteps,
          false,
        );
      }

      // Process each tool call
      for (const tc of response.toolCalls) {
        if (state.isOverLimit) break;

        let parsedArgs: Record<string, unknown>;
        try {
          parsedArgs = JSON.parse(tc.arguments);
        } catch {
          parsedArgs = {};
        }

        const toolCall: ToolCall = {
          id: tc.id,
          toolName: tc.name,
          args: parsedArgs,
          sessionId,
        };

        const toolCallStep: AgentStep = {
          type: "tool_call",
          content: `Calling tool: ${tc.name}`,
          toolCall,
          timestamp: Date.now(),
        };
        state.addStep(toolCallStep);
        this.deps.onStep?.(toolCallStep);

        const result = await this.deps.executeTool(toolCall);

        const toolResultStep: AgentStep = {
          type: "tool_result",
          content: result.output,
          toolResult: result,
          timestamp: Date.now(),
        };
        state.addStep(toolResultStep);
        this.deps.onStep?.(toolResultStep);

        // Add assistant message with tool calls to context
        messages.push({
          role: "assistant",
          content: response.content ?? "",
          toolCalls: [tc],
        });

        // Add tool result to context
        messages.push({
          role: "tool",
          content: result.success
            ? result.output
            : `Error: ${result.error}\n${result.output}`,
          toolCallId: tc.id,
        });
      }
    }

    // Over step limit
    const truncatedAnswer =
      "I've reached the maximum number of steps for this request. " +
      "Here's what I've done so far — please let me know how to proceed.";

    return createAgentResult(
      sessionId,
      truncatedAnswer,
      state.currentSteps,
      true,
    );
  }
}
