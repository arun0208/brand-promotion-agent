import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import type { LLMMessage, LongTermFact } from "../../core/types.js";
import type { ShortTermMemory } from "../../core/memory/ShortTermMemory.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * PromptBuilder — assembles the full prompt for the LLM.
 *
 * Combines:
 * - System prompt (from system.md)
 * - Agent persona (configurable per agent type)
 * - Relevant long-term memory
 * - Recent conversation history
 */
export class PromptBuilder {
  private systemPrompt: string;
  private personaPrompts: Map<string, string> = new Map();

  constructor() {
    this.systemPrompt = this.loadPromptFile("system.md");
    // Pre-load all persona prompts
    this.personaPrompts.set("orchestrator", this.loadPromptFile("orchestrator.md"));
    this.personaPrompts.set("creative-planner", this.loadPromptFile("creative-planner.md"));
    this.personaPrompts.set("image-gen", this.loadPromptFile("image-gen.md"));
  }

  /**
   * Build the complete message array for the LLM.
   */
  build(
    stm: ShortTermMemory,
    relevantFacts: LongTermFact[],
    persona = "orchestrator",
    maxHistoryEntries = 50,
  ): LLMMessage[] {
    const messages: LLMMessage[] = [];

    // 1. System prompt + persona
    const agentPrompt = this.personaPrompts.get(persona) ?? "";
    let system = this.systemPrompt + "\n\n" + agentPrompt;

    // 2. Inject relevant long-term memory
    if (relevantFacts.length > 0) {
      system += "\n\n## Relevant Memory\n";
      for (const fact of relevantFacts) {
        system += `- [${fact.tags.join(", ")}] ${fact.content}\n`;
      }
    }

    messages.push({ role: "system", content: system });

    // 3. Conversation history
    const history = stm.getRecent(maxHistoryEntries);
    for (const entry of history) {
      messages.push({
        role: entry.role === "tool" ? "tool" : entry.role,
        content: entry.content,
      });
    }

    return messages;
  }

  private loadPromptFile(filename: string): string {
    try {
      return readFileSync(resolve(__dirname, filename), "utf-8");
    } catch {
      return `[prompt file ${filename} not found]`;
    }
  }
}
