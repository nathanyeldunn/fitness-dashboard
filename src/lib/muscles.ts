/** Muscle taxonomy, keyword suggestions, and per-muscle progress math. Pure; no DB access. */

export const MUSCLE_GROUPS = {
  chest: { label: "Chest", subs: ["chest"] },
  back: { label: "Back", subs: ["lats", "traps", "lowBack"] },
  shoulders: { label: "Shoulders", subs: ["frontDelts", "sideDelts", "rearDelts"] },
  arms: { label: "Arms", subs: ["biceps", "triceps", "forearms"] },
  legs: { label: "Legs", subs: ["quads", "hamstrings", "glutes", "calves"] },
  core: { label: "Core", subs: ["abs", "obliques"] },
} as const;

export type MuscleGroup = keyof typeof MUSCLE_GROUPS;
export type Subgroup =
  | "chest" | "lats" | "traps" | "lowBack" | "frontDelts" | "sideDelts" | "rearDelts"
  | "biceps" | "triceps" | "forearms" | "quads" | "hamstrings" | "glutes" | "calves" | "abs" | "obliques";

export const GROUP_ORDER = Object.keys(MUSCLE_GROUPS) as MuscleGroup[];

export const SUB_LABELS: Record<Subgroup, string> = {
  chest: "Chest", lats: "Lats", traps: "Traps", lowBack: "Lower back",
  frontDelts: "Front delts", sideDelts: "Side delts", rearDelts: "Rear delts",
  biceps: "Biceps", triceps: "Triceps", forearms: "Forearms",
  quads: "Quads", hamstrings: "Hamstrings", glutes: "Glutes", calves: "Calves",
  abs: "Abs", obliques: "Obliques",
};

export const ALL_SUBS: Subgroup[] = GROUP_ORDER.flatMap((g) => [...MUSCLE_GROUPS[g].subs] as Subgroup[]);

export function groupOf(sub: Subgroup): MuscleGroup {
  return GROUP_ORDER.find((g) => (MUSCLE_GROUPS[g].subs as readonly string[]).includes(sub)) as MuscleGroup;
}

export interface MuscleTag {
  primary: Subgroup;
  secondary: Subgroup | null;
}

const RULES: [RegExp, MuscleTag][] = [
  [/leg curl|hamstring curl|nordic/, { primary: "hamstrings", secondary: null }],
  [/romanian|\brdl\b|stiff.?leg|good morning/, { primary: "hamstrings", secondary: "glutes" }],
  [/hip thrust|glute|bridge|pull.?through/, { primary: "glutes", secondary: "hamstrings" }],
  [/calf|calves/, { primary: "calves", secondary: null }],
  [/leg extension|sissy/, { primary: "quads", secondary: null }],
  [/squat|leg press|lunge|step.?up|hack/, { primary: "quads", secondary: "glutes" }],
  [/deadlift/, { primary: "hamstrings", secondary: "lowBack" }],
  [/face pull|rear delt|reverse (fly|flye|pec)|band pull.?apart/, { primary: "rearDelts", secondary: "traps" }],
  [/lateral raise|side raise|upright row/, { primary: "sideDelts", secondary: null }],
  [/front raise/, { primary: "frontDelts", secondary: null }],
  [/overhead press|shoulder press|military|\bohp\b|arnold|push press/, { primary: "frontDelts", secondary: "triceps" }],
  [/tricep|pushdown|push.?down|skull|jm press|kickback/, { primary: "triceps", secondary: null }],
  [/close.?grip bench|\bdip/, { primary: "triceps", secondary: "chest" }],
  [/bench|chest press|push.?up|pec deck|\bfly\b|flye|pec\b|cable crossover/, { primary: "chest", secondary: "triceps" }],
  [/shrug/, { primary: "traps", secondary: null }],
  [/back extension|hyperextension|reverse hyper/, { primary: "lowBack", secondary: "glutes" }],
  [/wrist|forearm|farmer/, { primary: "forearms", secondary: null }],
  [/curl|chin.?up/, { primary: "biceps", secondary: null }],
  [/row|pulldown|pull.?down|pull.?up|lat /, { primary: "lats", secondary: "biceps" }],
  [/woodchop|oblique|russian twist|side bend|pallof/, { primary: "obliques", secondary: null }],
  [/crunch|plank|sit.?up|leg raise|ab wheel|rollout|\babs?\b|hollow/, { primary: "abs", secondary: null }],
];

/** Keyword suggestion for an exercise name. Always shown to the user to confirm, never saved on its own. */
export function suggestMuscles(name: string): MuscleTag | null {
  const n = name.toLowerCase();
  for (const [re, tag] of RULES) if (re.test(n)) return { ...tag };
  return null;
}

export interface ExerciseSessionPoint {
  date: string;
  value: number;
}

export interface TaggedExercise {
  key: string;
  name: string;
  tag: MuscleTag;
  sessions: ExerciseSessionPoint[];
}

export interface SubProgress {
  pct: number;
  /** True while no contributing exercise has ESTABLISHED_SESSIONS sessions in the window. */
  provisional: boolean;
  contributions: { name: string; pct: number; weight: number; sessions: number }[];
}

/** Sessions in the window at which an exercise's trend stops being provisional. */
export const ESTABLISHED_SESSIONS = 4;

export const PROGRESS_WINDOW_DAYS = 84;
export const SECONDARY_WEIGHT = 0.5;
/** Points above/below the all-muscle average that count as ahead/lagging. */
export const LAG_THRESHOLD = 2;

/** One exercise's % change in e1RM over the window: mean of its first sessions vs mean of its last (up to 2 each). Null with fewer than 2 sessions or under 14 days apart. */
export function exerciseProgressPct(sessions: ExerciseSessionPoint[], today: string, addDays: (d: string, n: number) => string): number | null {
  return exerciseProgress(sessions, today, addDays)?.pct ?? null;
}

export function exerciseProgress(sessions: ExerciseSessionPoint[], today: string, addDays: (d: string, n: number) => string): { pct: number; sessions: number } | null {
  const start = addDays(today, -(PROGRESS_WINDOW_DAYS - 1));
  const inWindow = sessions.filter((s) => s.date >= start && s.date <= today).sort((a, b) => a.date.localeCompare(b.date));
  if (inWindow.length < 2) return null;
  const spanOk = inWindow[inWindow.length - 1].date >= addDays(inWindow[0].date, 14);
  if (!spanOk) return null;
  const k = Math.min(2, Math.floor(inWindow.length / 2));
  const mean = (xs: ExerciseSessionPoint[]) => xs.reduce((s, x) => s + x.value, 0) / xs.length;
  const base = mean(inWindow.slice(0, k));
  const now = mean(inWindow.slice(-k));
  if (base <= 0) return null;
  return { pct: ((now - base) / base) * 100, sessions: inWindow.length };
}

/** Per-subgroup progress: weighted mean of its exercises' % change (primary 1, secondary 0.5). Subgroups with no qualifying exercise are null. */
export function computeSubProgress(
  exercises: TaggedExercise[],
  today: string,
  addDays: (d: string, n: number) => string,
): Record<Subgroup, SubProgress | null> {
  const acc = {} as Record<Subgroup, { pct: number; weight: number; name: string; sessions: number }[]>;
  for (const s of ALL_SUBS) acc[s] = [];
  for (const ex of exercises) {
    const prog = exerciseProgress(ex.sessions, today, addDays);
    if (prog === null) continue;
    acc[ex.tag.primary].push({ pct: prog.pct, weight: 1, name: ex.name, sessions: prog.sessions });
    if (ex.tag.secondary && ex.tag.secondary !== ex.tag.primary) {
      acc[ex.tag.secondary].push({ pct: prog.pct, weight: SECONDARY_WEIGHT, name: ex.name, sessions: prog.sessions });
    }
  }
  const out = {} as Record<Subgroup, SubProgress | null>;
  for (const s of ALL_SUBS) {
    const all = acc[s];
    if (all.length === 0) {
      out[s] = null;
      continue;
    }
    // Once any exercise has a robust history, only robust exercises count; short histories take over as provisional only while nothing better exists.
    const solid = all.filter((r) => r.sessions >= ESTABLISHED_SESSIONS);
    const rows = solid.length > 0 ? solid : all;
    const wsum = rows.reduce((t, r) => t + r.weight, 0);
    out[s] = {
      pct: rows.reduce((t, r) => t + r.pct * r.weight, 0) / wsum,
      provisional: solid.length === 0,
      contributions: rows.map((r) => ({ name: r.name, pct: r.pct, weight: r.weight, sessions: r.sessions })),
    };
  }
  return out;
}

/** Group rollup: plain average of the group's subgroups that have data. */
export function groupProgress(sub: Record<Subgroup, SubProgress | null>): Record<MuscleGroup, number | null> {
  const out = {} as Record<MuscleGroup, number | null>;
  for (const g of GROUP_ORDER) {
    const vals = (MUSCLE_GROUPS[g].subs as readonly Subgroup[]).map((s) => sub[s]?.pct).filter((v): v is number => v !== undefined);
    out[g] = vals.length === 0 ? null : vals.reduce((a, b) => a + b, 0) / vals.length;
  }
  return out;
}

/** A group is provisional until at least one of its subgroups has established data. */
export function groupProvisional(sub: Record<Subgroup, SubProgress | null>): Record<MuscleGroup, boolean> {
  const out = {} as Record<MuscleGroup, boolean>;
  for (const g of GROUP_ORDER) {
    const subs = (MUSCLE_GROUPS[g].subs as readonly Subgroup[]).map((x) => sub[x]).filter((v): v is SubProgress => v !== null);
    out[g] = subs.length > 0 && subs.every((v) => v.provisional);
  }
  return out;
}

/** Average of every subgroup that has data. */
export function overallAverage(sub: Record<Subgroup, SubProgress | null>): number | null {
  const vals = ALL_SUBS.map((s) => sub[s]?.pct).filter((v): v is number => v !== undefined);
  return vals.length === 0 ? null : vals.reduce((a, b) => a + b, 0) / vals.length;
}

export type Standing = "ahead" | "even" | "lagging" | "none";

export function standing(value: number | null, avg: number | null): Standing {
  if (value === null || avg === null) return "none";
  const d = value - avg;
  return d >= LAG_THRESHOLD ? "ahead" : d <= -LAG_THRESHOLD ? "lagging" : "even";
}

export interface RawSession {
  date: string;
  strengthIndex: number | null;
  estimated1RM: number | null;
  bestReps: number | null;
  bestHold: number | null;
}

/**
 * The per-session number progress is measured on. Timed exercises use the longest hold; weight/reps exercises use
 * e1RM, or best reps when no load was ever used (bodyweight work). If an exercise has both kinds of session
 * (e.g. pull-ups that later gain weight), only the e1RM sessions are used so the scales never mix.
 */
export function progressSeries(setType: "weightReps" | "timed" | "assisted" | "repsOnly", sessions: RawSession[]): ExerciseSessionPoint[] {
  if (setType === "assisted") return [];
  if (setType === "timed") {
    return sessions.filter((s) => (s.bestHold ?? 0) > 0).map((s) => ({ date: s.date, value: s.bestHold as number }));
  }
  const weighted = sessions
    .map((s) => ({ date: s.date, value: s.strengthIndex ?? s.estimated1RM ?? 0 }))
    .filter((s) => s.value > 0);
  if (weighted.length > 0) return weighted;
  return sessions.filter((s) => (s.bestReps ?? 0) > 0).map((s) => ({ date: s.date, value: s.bestReps as number }));
}

export interface WeeklyExerciseVolume {
  tonnage: number;
  hardSets: number;
  tag: MuscleTag | null;
}

export interface GroupVolume {
  tonnage: number;
  hardSets: number;
}

/**
 * Splits each exercise's weekly volume across muscle groups. The primary muscle takes 2/3 and the secondary 1/3
 * (the same 1 : 0.5 weighting used for progress), so group totals always add up to the true total. Untagged exercises
 * land in `untagged`.
 */
export function weeklyVolumeByGroup(rows: WeeklyExerciseVolume[]): { groups: Record<MuscleGroup, GroupVolume>; untagged: GroupVolume } {
  const groups = {} as Record<MuscleGroup, GroupVolume>;
  for (const g of GROUP_ORDER) groups[g] = { tonnage: 0, hardSets: 0 };
  const untagged: GroupVolume = { tonnage: 0, hardSets: 0 };
  for (const r of rows) {
    if (!r.tag) {
      untagged.tonnage += r.tonnage;
      untagged.hardSets += r.hardSets;
      continue;
    }
    const pg = groupOf(r.tag.primary);
    const sg = r.tag.secondary ? groupOf(r.tag.secondary) : null;
    const secShare = sg ? SECONDARY_WEIGHT / (1 + SECONDARY_WEIGHT) : 0;
    groups[pg].tonnage += r.tonnage * (1 - secShare);
    groups[pg].hardSets += r.hardSets * (1 - secShare);
    if (sg) {
      groups[sg].tonnage += r.tonnage * secShare;
      groups[sg].hardSets += r.hardSets * secShare;
    }
  }
  return { groups, untagged };
}
