/** Tiny pub/sub so widgets that log data inline (water, supplements, later weigh-ins) keep every other tile on Home in sync. */
const listeners = new Set<() => void>();

export function subscribeHomeData(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function emitHomeDataChanged(): void {
  for (const fn of listeners) fn();
}
