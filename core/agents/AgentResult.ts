import type { AgentStep, AgentRunResult } from "../types.js";

/**
 * Create a structured agent result.
 */
export function createAgentResult(
  sessionId: string,
  finalAnswer: string,
  steps: AgentStep[],
  truncated: boolean,
): AgentRunResult {
  return {
    sessionId,
    finalAnswer,
    steps,
    totalSteps: steps.length,
    truncated,
  };
}
