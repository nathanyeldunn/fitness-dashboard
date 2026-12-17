/**
 * Items you've unchecked before flipping the toggle on ("skipped today"). Kept per day on this device so the
 * toggle can commit "I took the checked ones" without losing which were skipped; once the toggle is on, the
 * logged entries are the source of truth.
 */
const skipKey = (date: string) => `home.supplements.skipped.${date}`;
export function readSkipped(date: string): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(skipKey(date)) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}
export function writeSkipped(date: string, ids: Set<string>) {
  try {
    localStorage.setItem(skipKey(date), JSON.stringify([...ids]));
  } catch {
    /* storage unavailable: skips just won't persist across reloads */
  }
}
