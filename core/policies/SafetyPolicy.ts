import type { NormalizedMessage, PolicyResult } from "../types.js";

/**
 * SafetyPolicy — deterministic message validation.
 * No LLM calls. Pure rules.
 */

const MAX_MESSAGE_LENGTH = 50_000;
const MAX_MESSAGES_PER_MINUTE = 30;

export class SafetyPolicy {
  private rateLimitMap: Map<string, number[]> = new Map();

  evaluateIncoming(message: NormalizedMessage): PolicyResult {
    // Empty message
    if (!message.text.trim()) {
      return { decision: "deny", reason: "Empty message" };
    }

    // Length check
    if (message.text.length > MAX_MESSAGE_LENGTH) {
      return {
        decision: "deny",
        reason: `Message exceeds maximum length of ${MAX_MESSAGE_LENGTH} characters`,
      };
    }

    // Rate limiting
    const key = `${message.sender}:${message.channel}`;
    const now = Date.now();
    const timestamps = this.rateLimitMap.get(key) ?? [];
    const recent = timestamps.filter((t) => now - t < 60_000);
    recent.push(now);
    this.rateLimitMap.set(key, recent);

    if (recent.length > MAX_MESSAGES_PER_MINUTE) {
      return {
        decision: "deny",
        reason: `Rate limit exceeded: ${MAX_MESSAGES_PER_MINUTE} messages per minute`,
      };
    }

    return { decision: "allow", reason: "Message passed safety checks" };
  }

  evaluateOutgoing(text: string): PolicyResult {
    if (text.length > MAX_MESSAGE_LENGTH) {
      return {
        decision: "deny",
        reason: "Response exceeds maximum length",
      };
    }
    return { decision: "allow", reason: "Response passed safety checks" };
  }
}
