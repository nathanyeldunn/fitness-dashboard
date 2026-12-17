import { MILESTONES, WEIGHTS, type Item, type LockedStreak } from "./lockedInStreak";

export interface DailyInsight {
  id: string;
  tone: "good" | "bad";
  text: string;
  /** Higher shows first. */
  priority: number;
}

export interface InsightInput {
  today: string;
  /** Sunday that starts this week. */
  weekStart: string;
  streak: LockedStreak;
  /** Items with anything logged, so an unused one is never praised or faulted. */
  logged: Set<Item>;
  /** A personal record set in the last few days. */
  record: { exercise: string; weight: number; reps: number } | null;
  week: { done: number; target: number; level: "short" | "under" | null } | null;
  /** Muscle group falling behind its usual volume, lower case. */
  laggingGroup: string | null;
  /** Null when bodyweight is not tracked. */
  weighInsThisWeek: number | null;
}

/**
 * At most one thing going well and one to work on, the good one first. After a
 * day with every goal missed, nothing positive is offered.
 */
export function dailyInsights(c: InsightInput): DailyInsight[] {
  const out: DailyInsight[] = [];
  const add = (id: string, tone: DailyInsight["tone"], priority: number, text: string) => out.push({ id, tone, priority, text });
  // Finished days only, newest first: today is still open.
  const past = c.streak.days.filter((d) => d.date < c.today).reverse();

  if (c.record) add("record", "good", 90, `New best on ${c.record.exercise}: ${c.record.weight} lb × ${c.record.reps}.`);

  if (c.streak.current > 0 && c.streak.days.some((d) => d.date >= c.weekStart && d.date < c.today && d.status === "grace")) {
    add("grace", "bad", 85, `This week's forgiven day is used. Another miss resets your ${c.streak.current}-day streak.`);
  }
  const next = MILESTONES.find((m) => m > c.streak.current);
  if (next !== undefined && next - c.streak.current === 1) add("milestone", "good", 80, `Lock in today to reach ${next} days.`);

  const recent = past.slice(0, 3);
  for (const item of ["Protein", "Water", "Sleep"] as const) {
    const missed = recent.filter((d) => d.failed.includes(item)).length;
    if (c.logged.has(item) && missed >= 2) add(item, "bad", 60 + WEIGHTS[item], `${item} goal missed ${missed} of the last ${recent.length} days.`);
  }
  let run = 0;
  while (run < past.length && !past[run].failed.includes("Protein")) run += 1;
  if (c.logged.has("Protein") && run >= 5) add("protein-run", "good", 55, `Protein goal hit ${run} days running.`);

  // Improvement: more goal days in the last seven than in the seven before.
  for (const item of ["Protein", "Water", "Sleep"] as const) {
    if (!c.logged.has(item) || past.length < 14) continue;
    const hits = (from: number) => past.slice(from, from + 7).filter((d) => !d.failed.includes(item)).length;
    const [now, before] = [hits(0), hits(7)];
    if (now > before) add(`${item}-up`, "good", 60 + now - before, `${item} goal hit ${now} of the last 7 days, up from ${before}.`);
  }

  if (c.week?.level === "under") add("week", "bad", 88, "The 4-session minimum is out of reach this week.");
  else if (c.week?.level === "short") add("week", "bad", 65, `The full ${c.week.target} sessions are out of reach this week, but the minimum still counts.`);
  else if (c.week && c.week.done >= c.week.target) add("week", "good", 75, c.week.target === 1 ? "This week's session is done." : `All ${c.week.target} sessions done this week.`);

  if (c.weighInsThisWeek !== null && c.weighInsThisWeek < 3 && new Date(`${c.today}T00:00:00Z`).getUTCDay() >= 4) {
    add("weigh-ins", "bad", 50, `${c.weighInsThisWeek} of 3 weigh-ins so far this week.`);
  }
  if (c.laggingGroup) add("volume", "bad", 40, `Your ${c.laggingGroup} volume is down this week.`);

  const daily = (["Protein", "Water", "Sleep"] as const).filter((item) => c.logged.has(item));
  const slacked = past.length > 0 && daily.length > 0 && daily.every((item) => past[0].failed.includes(item));
  const top = (tone: DailyInsight["tone"]) => out.filter((i) => i.tone === tone).sort((a, b) => b.priority - a.priority)[0];
  return [slacked ? undefined : top("good"), top("bad")].filter((i): i is DailyInsight => i !== undefined);
}
