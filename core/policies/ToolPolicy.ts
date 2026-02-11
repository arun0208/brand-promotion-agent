import type { ToolCall, PolicyResult } from "../types.js";

/**
 * ToolPolicy — deterministic tool execution rules.
 *
 * Three-level decision: allow → deny → ask.
 * Dangerous patterns are blocked. Image generation requires approval by default.
 */

const DANGEROUS_PATTERNS = [
  /rm\s+-rf\s+\//,
  /mkfs/,
  /dd\s+if=.*of=\/dev/,
  /:\(\)\{\s*:\|:&\s*\};:/,
  />\s*\/dev\/sd/,
];

const AUTO_APPROVED_TOOLS = [
  "creative_planner",
  "brand_research",
];

const ALWAYS_ASK_TOOLS = [
  "nano_banana_generate",
  "shell",
];

export class ToolPolicy {
  evaluate(call: ToolCall): PolicyResult {
    // Auto-approved tools
    if (AUTO_APPROVED_TOOLS.includes(call.toolName)) {
      return { decision: "allow", reason: `Tool ${call.toolName} is auto-approved` };
    }

    // Dangerous pattern check for shell commands
    if (call.toolName === "shell" && typeof call.args.command === "string") {
      for (const pattern of DANGEROUS_PATTERNS) {
        if (pattern.test(call.args.command)) {
          return {
            decision: "deny",
            reason: `Dangerous command pattern detected: ${pattern.source}`,
          };
        }
      }
    }

    // Always-ask tools
    if (ALWAYS_ASK_TOOLS.includes(call.toolName)) {
      return {
        decision: "ask",
        reason: `Tool ${call.toolName} requires explicit approval`,
      };
    }

    // Default: ask
    return { decision: "ask", reason: "Unknown tool — requires approval" };
  }
}
