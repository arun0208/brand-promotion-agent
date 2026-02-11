import type { MemoryProposalData, PolicyResult } from "../types.js";

/**
 * MemoryPolicy — guards what gets stored in long-term memory.
 * Blocks sensitive data. Enforces size limits.
 */

const MAX_FACT_LENGTH = 2000;

const SENSITIVE_PATTERNS = [
  /password/i,
  /api[_-]?key/i,
  /secret[_-]?key/i,
  /token\s*[:=]/i,
  /bearer\s+\S+/i,
  /\b\d{4}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/, // credit card
  /\b\d{3}-\d{2}-\d{4}\b/, // SSN
];

export class MemoryPolicy {
  evaluate(proposal: MemoryProposalData): PolicyResult {
    // Length check
    if (proposal.content.length > MAX_FACT_LENGTH) {
      return {
        decision: "deny",
        reason: `Fact exceeds maximum length of ${MAX_FACT_LENGTH} characters`,
      };
    }

    // Sensitive data check
    for (const pattern of SENSITIVE_PATTERNS) {
      if (pattern.test(proposal.content)) {
        return {
          decision: "deny",
          reason: `Potentially sensitive data detected: ${pattern.source}`,
        };
      }
    }

    // Empty content
    if (!proposal.content.trim()) {
      return { decision: "deny", reason: "Empty fact content" };
    }

    return { decision: "allow", reason: "Memory proposal passed policy checks" };
  }
}
