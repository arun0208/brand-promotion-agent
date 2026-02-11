import type { NormalizedMessage } from "../types.js";
import type { SessionManager } from "../sessions/SessionManager.js";
import type { Session } from "../sessions/Session.js";

/**
 * MessageRouter — routes messages to sessions.
 *
 * Deterministic routing: channel:sender → session.
 */
export class MessageRouter {
  constructor(private sessionManager: SessionManager) {}

  route(message: NormalizedMessage): { sessionId: string; session: Session } {
    const session = this.sessionManager.getOrCreate(message);
    return { sessionId: session.id, session };
  }
}
