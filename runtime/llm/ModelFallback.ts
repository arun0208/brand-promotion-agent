import type { LLMClientOptions, LLMMessage, LLMResponse, ToolDefinition } from "../../core/types.js";
import type { LLMClient } from "./LLMClient.js";
import { createClient } from "./ClientFactory.js";

/**
 * ModelFallback — tries models in order until success.
 *
 * Supports mixing providers in the fallback chain.
 * Example: Groq 70B → Groq 8B → GPT-4o → GPT-4o-mini
 */
export interface ModelFallbackConfig {
  models: LLMClientOptions[];
  maxRetries?: number;
}

export class ModelFallback {
  private clients: Array<{ client: LLMClient; label: string }>;
  private maxRetries: number;

  constructor(config: ModelFallbackConfig) {
    if (config.models.length === 0) {
      throw new Error("ModelFallback requires at least one model");
    }

    this.maxRetries = config.maxRetries ?? 1;
    this.clients = config.models.map((opts) => ({
      client: createClient(opts),
      label: `${opts.provider}/${opts.model}`,
    }));
  }

  async chat(messages: LLMMessage[], tools?: ToolDefinition[]): Promise<LLMResponse> {
    const errors: string[] = [];

    for (const { client, label } of this.clients) {
      for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
        try {
          return await client.chat(messages, tools);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          errors.push(`${label} (attempt ${attempt + 1}): ${msg}`);
        }
      }
    }

    throw new Error(
      `All models failed:\n${errors.map((e) => `  - ${e}`).join("\n")}`,
    );
  }
}
