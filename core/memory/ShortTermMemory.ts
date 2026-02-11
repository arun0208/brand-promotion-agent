import type { MemoryEntry, LLMMessage } from "../types.js";

/**
 * ShortTermMemory — per-session conversation transcript.
 *
 * Stored as an in-memory array, periodically flushed to JSONL files.
 * This is the "working memory" used to build prompts.
 */

const DEFAULT_MAX_ENTRIES = 200;

export class ShortTermMemory {
  private entries: MemoryEntry[] = [];
  private maxEntries: number;

  constructor(
    readonly sessionId: string,
    maxEntries = DEFAULT_MAX_ENTRIES,
  ) {
    this.maxEntries = maxEntries;
  }

  append(entry: Omit<MemoryEntry, "id" | "sessionId" | "timestamp">): MemoryEntry {
    const full: MemoryEntry = {
      id: `mem_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      sessionId: this.sessionId,
      timestamp: Date.now(),
      ...entry,
    };

    this.entries.push(full);

    // Evict oldest if over limit
    if (this.entries.length > this.maxEntries) {
      this.entries = this.entries.slice(-this.maxEntries);
    }

    return full;
  }

  getRecent(count?: number): MemoryEntry[] {
    if (count === undefined) return [...this.entries];
    return this.entries.slice(-count);
  }

  /**
   * Convert transcript to LLM message format for prompt assembly.
   */
  toLLMMessages(): LLMMessage[] {
    return this.entries.map((e) => ({
      role: e.role === "tool" ? "tool" : e.role,
      content: e.content,
    }));
  }

  /**
   * Get a plain-text summary of the conversation for context compression.
   */
  toTranscriptText(): string {
    return this.entries
      .map((e) => `[${e.role}] ${e.content}`)
      .join("\n");
  }

  size(): number {
    return this.entries.length;
  }

  clear(): void {
    this.entries = [];
  }

  /**
   * Export as JSONL string for persistence.
   */
  toJSONL(): string {
    return this.entries.map((e) => JSON.stringify(e)).join("\n");
  }

  /**
   * Load from JSONL string.
   */
  static fromJSONL(sessionId: string, jsonl: string): ShortTermMemory {
    const stm = new ShortTermMemory(sessionId);
    const lines = jsonl.split("\n").filter((l) => l.trim());
    for (const line of lines) {
      stm.entries.push(JSON.parse(line) as MemoryEntry);
    }
    return stm;
  }
}
