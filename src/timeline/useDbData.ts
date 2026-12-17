import { useEffect, useState } from "react";
import Dexie from "dexie";

const DEBOUNCE_MS = 250;

/**
 * Loads data for `key` and reloads after any database write, so a section's
 * summary follows what is logged anywhere. `data` is null until the current
 * key has loaded.
 */
export function useDbData<T>(key: string, load: () => Promise<T>): T | null {
  const [state, setState] = useState<{ key: string; data: T } | null>(null);
  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;
    let latest = 0;
    const run = () => {
      const n = ++latest;
      void load().then((data) => {
        if (!cancelled && n === latest) setState({ key, data });
      });
    };
    const changed = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(run, DEBOUNCE_MS);
    };
    run();
    Dexie.on("storagemutated", changed);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      Dexie.on("storagemutated").unsubscribe(changed);
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return state && state.key === key ? state.data : null;
}
