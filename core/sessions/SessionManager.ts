import type { NormalizedMessage, SessionConfig } from "../types.js";
import type { LongTermMemory } from "../memory/LongTermMemory.js";
import { Session } from "./Session.js";

/**
 * SessionManager — creates and retrieves sessions.
 *
 * Deterministic session IDs: channel:sender
 * All sessions share the same LongTermMemory instance.
 */
export class SessionManager {
  private sessions: Map<string, Session> = new Map();
  private ltm: LongTermMemory;

  constructor(ltm: LongTermMemory) {
    this.ltm = ltm;
  }

  /**
   * Get or create a session for a message.
   */
  getOrCreate(message: NormalizedMessage): Session {
    const id = `${message.channel}:${message.sender}`;

    let session = this.sessions.get(id);
    if (!session) {
      const config: SessionConfig = {
        id,
        channel: message.channel,
        responseMode: "always",
        createdAt: Date.now(),
      };
      session = new Session(config, this.ltm);
      this.sessions.set(id, session);
    }

    if (!session.isActive) {
      session.activate();
    }

    return session;
  }

  get(id: string): Session | undefined {
    return this.sessions.get(id);
  }

  listActive(): Session[] {
    return Array.from(this.sessions.values()).filter((s) => s.isActive);
  }

  size(): number {
    return this.sessions.size;
  }
}
