import type { AgentStep } from "../types.js";

/**
 * AgentState — tracks agent execution state.
 */

const DEFAULT_MAX_STEPS = 20;

export class AgentState {
  readonly sessionId: string;
  private steps: AgentStep[] = [];
  private finished = false;
  private maxSteps: number;

  constructor(sessionId: string, maxSteps = DEFAULT_MAX_STEPS) {
    this.sessionId = sessionId;
    this.maxSteps = maxSteps;
  }

  addStep(step: AgentStep): void {
    this.steps.push(step);
  }

  finish(): void {
    this.finished = true;
  }

  get isFinished(): boolean {
    return this.finished;
  }

  get isOverLimit(): boolean {
    return this.steps.length >= this.maxSteps;
  }

  get currentSteps(): AgentStep[] {
    return [...this.steps];
  }

  get stepCount(): number {
    return this.steps.length;
  }
}
