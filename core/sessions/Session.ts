import type { SessionConfig } from "../types.js";
import { ShortTermMemory } from "../memory/ShortTermMemory.js";
import type { LongTermMemory } from "../memory/LongTermMemory.js";

/**
 * Session — one conversation context.
 *
 * Owns short-term memory. References shared long-term memory.
 */
export class Session {
  readonly config: SessionConfig;
  readonly shortTermMemory: ShortTermMemory;
  readonly longTermMemory: LongTermMemory;
  private active = true;

  constructor(config: SessionConfig, ltm: LongTermMemory) {
    this.config = config;
    this.shortTermMemory = new ShortTermMemory(config.id);
    this.longTermMemory = ltm;
  }

  get id(): string {
    return this.config.id;
  }

  get isActive(): boolean {
    return this.active;
  }

  activate(): void {
    this.active = true;
  }

  deactivate(): void {
    this.active = false;
  }
}
