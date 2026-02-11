import type { LLMClientOptions } from "../../core/types.js";
import type { LLMClient } from "./LLMClient.js";
import { OpenAIClient } from "./OpenAIClient.js";
import { GroqClient } from "./GroqClient.js";

/**
 * ClientFactory — creates LLM clients by provider.
 * Easy to extend with new providers.
 */
export function createClient(options: LLMClientOptions): LLMClient {
  switch (options.provider) {
    case "openai":
      return new OpenAIClient(options);
    case "groq":
      return new GroqClient(options);
    default:
      throw new Error(`Unknown LLM provider: ${options.provider}`);
  }
}
