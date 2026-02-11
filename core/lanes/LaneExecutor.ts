import { Lane } from "./Lane.js";

/**
 * LaneExecutor — manages all lanes.
 *
 * One lane per session. Serializes work within each session.
 * Different sessions run concurrently.
 */
export class LaneExecutor {
  private lanes: Map<string, Lane> = new Map();

  async submit<T>(laneId: string, taskId: string, fn: () => Promise<T>): Promise<T> {
    let lane = this.lanes.get(laneId);
    if (!lane) {
      lane = new Lane(laneId);
      this.lanes.set(laneId, lane);
    }
    return lane.submit(taskId, fn);
  }

  getLane(id: string): Lane | undefined {
    return this.lanes.get(id);
  }

  activeLanes(): number {
    let count = 0;
    for (const lane of this.lanes.values()) {
      if (lane.isRunning) count++;
    }
    return count;
  }

  totalLanes(): number {
    return this.lanes.size;
  }
}
