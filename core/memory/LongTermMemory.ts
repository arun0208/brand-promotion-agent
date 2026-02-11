import type { LongTermFact } from "../types.js";

/**
 * LongTermMemory — persistent facts and knowledge.
 *
 * The agent proposes facts; the gateway + policy decide what gets stored.
 * For the personal brand system, this holds face features, style preferences,
 * past campaign results, and learned visual preferences.
 */
export class LongTermMemory {
  private facts: Map<string, LongTermFact> = new Map();

  store(fact: LongTermFact): void {
    this.facts.set(fact.id, fact);
  }

  get(id: string): LongTermFact | undefined {
    return this.facts.get(id);
  }

  delete(id: string): boolean {
    return this.facts.delete(id);
  }

  /**
   * Search facts by keyword matching across content and tags.
   */
  search(query: string, limit = 10): LongTermFact[] {
    const queryLower = query.toLowerCase();
    const queryTerms = queryLower.split(/\s+/);

    const scored: Array<{ fact: LongTermFact; score: number }> = [];

    for (const fact of this.facts.values()) {
      let score = 0;
      const contentLower = fact.content.toLowerCase();
      const tagString = fact.tags.join(" ").toLowerCase();

      for (const term of queryTerms) {
        if (contentLower.includes(term)) score += 1;
        if (tagString.includes(term)) score += 2; // tags weighted higher
      }

      if (score > 0) {
        scored.push({ fact, score });
      }
    }

    return scored
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map((s) => s.fact);
  }

  /**
   * Search facts by specific tags.
   */
  searchByTags(tags: string[], limit = 10): LongTermFact[] {
    const tagsLower = tags.map((t) => t.toLowerCase());
    const results: LongTermFact[] = [];

    for (const fact of this.facts.values()) {
      const factTagsLower = fact.tags.map((t) => t.toLowerCase());
      const hasMatch = tagsLower.some((t) => factTagsLower.includes(t));
      if (hasMatch) {
        results.push(fact);
        if (results.length >= limit) break;
      }
    }

    return results;
  }

  /**
   * Get all facts (for export / display).
   */
  all(): LongTermFact[] {
    return Array.from(this.facts.values());
  }

  size(): number {
    return this.facts.size;
  }

  /**
   * Export as Markdown for human readability.
   */
  toMarkdown(): string {
    const lines: string[] = ["# Long-Term Memory\n"];

    for (const fact of this.facts.values()) {
      lines.push(`## ${fact.id}`);
      lines.push(`- **Tags:** ${fact.tags.join(", ")}`);
      lines.push(`- **Source:** ${fact.source}`);
      lines.push(`- **Created:** ${new Date(fact.createdAt).toISOString()}`);
      lines.push(`\n${fact.content}\n`);
    }

    return lines.join("\n");
  }

  /**
   * Load facts from a flat array (e.g. from storage).
   */
  loadAll(facts: LongTermFact[]): void {
    for (const fact of facts) {
      this.facts.set(fact.id, fact);
    }
  }
}
