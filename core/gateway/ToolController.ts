import type { ToolCall, ToolResult, PolicyResult } from "../types.js";
import type { ToolRegistry } from "../tools/ToolRegistry.js";
import type { ToolPolicy } from "../policies/ToolPolicy.js";

/**
 * Callback for asking user approval.
 * Returns true if approved, false if denied.
 */
export type ApprovalCallback = (call: ToolCall, reason: string) => Promise<boolean>;

/**
 * ToolController — mediates all tool execution.
 *
 * Evaluates policy before execution.
 * Prompts user if policy says "ask".
 * Default: deny if no approval handler.
 */
export class ToolController {
  private approvalCallback?: ApprovalCallback;

  constructor(
    private registry: ToolRegistry,
    private policy: ToolPolicy,
    approvalCallback?: ApprovalCallback,
  ) {
    this.approvalCallback = approvalCallback;
  }

  setApprovalCallback(cb: ApprovalCallback): void {
    this.approvalCallback = cb;
  }

  async execute(call: ToolCall): Promise<ToolResult> {
    // Evaluate policy
    const policyResult: PolicyResult = this.policy.evaluate(call);

    if (policyResult.decision === "deny") {
      return {
        callId: call.id,
        toolName: call.toolName,
        output: "",
        success: false,
        error: `Policy denied: ${policyResult.reason}`,
      };
    }

    if (policyResult.decision === "ask") {
      if (!this.approvalCallback) {
        return {
          callId: call.id,
          toolName: call.toolName,
          output: "",
          success: false,
          error: "Tool requires approval but no approval handler is configured",
        };
      }

      const approved = await this.approvalCallback(call, policyResult.reason);
      if (!approved) {
        return {
          callId: call.id,
          toolName: call.toolName,
          output: "",
          success: false,
          error: "User denied tool execution",
        };
      }
    }

    // Execute
    return this.registry.execute(call);
  }
}
