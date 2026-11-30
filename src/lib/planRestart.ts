import type { CalendarDayRecord } from "./db/schema";

export interface QueueItem {
  id: string;
  status: CalendarDayRecord["status"];
}

export interface RestartChange {
  /** Unfinished days before the chosen one: they leave the queue. */
  skip: string[];
  /** Skipped days from the chosen one onward: they rejoin the queue. */
  requeue: string[];
  /** Completed days from the chosen one onward: the old attempt is kept, the day reopens. */
  archive: string[];
}

/**
 * What it takes to make `targetId` the next workout. `queue` is every day in
 * order, from the first scheduled plan through the end of the chosen day's
 * plan. Completed days before the target stay completed.
 */
export function planRestart(queue: QueueItem[], targetId: string): RestartChange {
  const change: RestartChange = { skip: [], requeue: [], archive: [] };
  const target = queue.findIndex((q) => q.id === targetId);
  if (target < 0) return change;
  queue.forEach((q, i) => {
    if (i < target) {
      if (q.status === "scheduled") change.skip.push(q.id);
    } else if (q.status === "completed") {
      change.archive.push(q.id);
    } else if (q.status !== "scheduled") {
      change.requeue.push(q.id);
    }
  });
  return change;
}
