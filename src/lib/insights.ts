/** Share of available days trained, as a whole percent; null with no days to judge. */
export function trainedShare(trained: number, available: number): number | null {
  return available > 0 ? Math.min(100, Math.round((trained / available) * 100)) : null;
}

/**
 * The group furthest below its own recent weekly average in hard sets.
 * `weeks` is newest first; null when nothing has fallen behind.
 */
export function laggingGroup<G extends string>(weeks: Record<G, { hardSets: number }>[]): G | null {
  const [now, ...before] = weeks;
  if (!now || before.length === 0) return null;
  let worst: G | null = null;
  let gap = 0;
  for (const group of Object.keys(now) as G[]) {
    const usual = before.reduce((t, w) => t + w[group].hardSets, 0) / before.length;
    const short = usual > 0 ? (usual - now[group].hardSets) / usual : 0;
    if (short > gap) {
      gap = short;
      worst = group;
    }
  }
  return worst;
}
