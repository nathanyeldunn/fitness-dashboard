import { useEffect, useState } from "react";
import { getMuscleSnapshot, type MuscleSnapshot } from "../lib/db/muscleData";
import {
  GROUP_ORDER,
  MUSCLE_GROUPS,
  SUB_LABELS,
  groupOf,
  standing,
  type MuscleGroup,
  type Standing,
  type Subgroup,
} from "../lib/muscles";
import { TagExercisesSheet } from "./TagExercisesSheet";

const FILL: Record<Standing, string> = {
  ahead: "var(--success)",
  even: "var(--accent)",
  lagging: "var(--danger)",
  none: "var(--surface)",
};

const SIL_HALF = "M38 38 Q60 31 82 38 Q80 70 74 104 Q60 110 46 104 Q40 70 38 38Z";
const SIL_ARM = "M37 40 Q27 42 26 60 Q24 80 26 86 Q21 102 20 116 Q22 121 28 119 Q33 104 35 90 Q38 78 39 62 Q40 48 37 40Z";
const SIL_LEG = "M43 116 Q36 140 42 162 Q39 186 44 214 L55 214 Q58 186 57 164 Q60 140 58 118Z";

interface Shape {
  sub: Subgroup;
  d: string;
  mirror: boolean;
}

/** Each path is drawn for the figure's left side; `mirror` also draws its right-side twin. */
const FRONT: Shape[] = [
  { sub: "sideDelts", d: "M37 40 Q29 41 28 54 Q30 59 34 58 Q35 48 37 40Z", mirror: true },
  { sub: "frontDelts", d: "M37 40 Q42 42 42 50 Q41 57 35 59 Q35 48 37 40Z", mirror: true },
  { sub: "chest", d: "M42 44 Q52 41 60 46 L60 63 Q50 69 43 61 Q40 53 42 44Z", mirror: true },
  { sub: "obliques", d: "M42 66 Q42 86 47 101 L52 99 L52 68 Q47 66 42 66Z", mirror: true },
  { sub: "abs", d: "M52 67 L68 67 Q69 86 67 100 Q60 105 53 100 Q51 86 52 67Z", mirror: false },
  { sub: "biceps", d: "M29 58 Q27 69 29 80 L36 80 Q39 69 37 58 Q33 54 29 58Z", mirror: true },
  { sub: "forearms", d: "M26 87 Q22 102 21 115 L27 117 Q32 103 34 91Z", mirror: true },
  { sub: "quads", d: "M44 121 Q39 142 43 161 L57 161 Q58 141 58 124Z", mirror: true },
  { sub: "calves", d: "M44 167 Q41 186 45 206 L54 206 Q57 186 56 167Z", mirror: true },
];

const BACK: Shape[] = [
  { sub: "rearDelts", d: "M37 40 Q29 41 28 54 Q32 63 40 57 Q43 47 40 41Z", mirror: true },
  { sub: "lats", d: "M41 58 Q42 80 48 97 L59 95 L59 68 Q47 68 41 58Z", mirror: true },
  { sub: "traps", d: "M60 34 Q46 38 40 44 Q50 57 60 64 Q70 57 80 44 Q74 38 60 34Z", mirror: false },
  { sub: "lowBack", d: "M52 91 L68 91 L67 105 L53 105Z", mirror: false },
  { sub: "triceps", d: "M29 58 Q27 69 29 80 L36 80 Q39 69 37 58 Q33 54 29 58Z", mirror: true },
  { sub: "forearms", d: "M26 87 Q22 102 21 115 L27 117 Q32 103 34 91Z", mirror: true },
  { sub: "glutes", d: "M43 107 Q40 124 52 129 Q60 126 60 112 Q52 104 43 107Z", mirror: true },
  { sub: "hamstrings", d: "M44 131 Q40 147 44 163 L57 163 Q58 147 58 131Z", mirror: true },
  { sub: "calves", d: "M44 167 Q38 184 44 207 L55 207 Q58 186 56 167Z", mirror: true },
];

type Selection = { kind: "group"; id: MuscleGroup } | { kind: "sub"; id: Subgroup } | null;

function fmt(v: number | null): string {
  return v === null ? "—" : `${v >= 0 ? "+" : ""}${v.toFixed(1)}%`;
}

function Silhouette({ ox }: { ox: number }) {
  const mirror = "translate(120 0) scale(-1 1)";
  return (
    <g transform={`translate(${ox} 0)`} fill="var(--surface)" stroke="var(--surface-raised)" strokeWidth="1">
      <ellipse cx="60" cy="17" rx="9" ry="11" />
      <rect x="55" y="26" width="10" height="9" rx="3" />
      <path d={SIL_HALF} />
      <path d={SIL_ARM} />
      <path d={SIL_ARM} transform={mirror} />
      <path d="M44 104 Q60 112 76 104 L79 120 Q60 128 41 120Z" />
      <path d={SIL_LEG} />
      <path d={SIL_LEG} transform={mirror} />
    </g>
  );
}

/** Trends-tab muscle balance: front and back body map shaded by 12-week e1RM progress against your all-muscle average. */
export function MuscleBalanceCard() {
  const [snap, setSnap] = useState<MuscleSnapshot | null>(null);
  const [sel, setSel] = useState<Selection>(null);
  const [tagging, setTagging] = useState(false);

  function load() {
    void getMuscleSnapshot().then(setSnap);
  }
  useEffect(load, []);

  if (!snap) return null;

  const activeGroup: MuscleGroup | null = sel ? (sel.kind === "group" ? sel.id : groupOf(sel.id)) : null;
  const std = (s: Subgroup) => standing(snap.sub[s]?.pct ?? null, snap.average);

  function regions(shapes: Shape[], ox: number) {
    return shapes.flatMap((sh) => {
      const dim = activeGroup !== null && groupOf(sh.sub) !== activeGroup;
      const status = std(sh.sub);
      const chosen = sel?.kind === "sub" && sel.id === sh.sub;
      const make = (mirrored: boolean) => (
        <path
          key={`${sh.sub}${mirrored ? "m" : ""}`}
          d={sh.d}
          className={chosen ? "muscle-map__region muscle-map__region--on" : "muscle-map__region"}
          fill={FILL[status]}
          fillOpacity={dim ? 0.25 : snap!.sub[sh.sub]?.provisional ? 0.5 : 1}
          strokeDasharray={status === "none" ? "3 2" : undefined}
          transform={`translate(${mirrored ? ox + 120 : ox} 0)${mirrored ? " scale(-1 1)" : ""}`}
          role="button"
          aria-label={`${SUB_LABELS[sh.sub]}: ${fmt(snap!.sub[sh.sub]?.pct ?? null)}`}
          onClick={() => setSel({ kind: "sub", id: sh.sub })}
        />
      );
      return sh.mirror ? [make(false), make(true)] : [make(false)];
    });
  }

  const selSub = sel?.kind === "sub" ? sel.id : null;
  const selGroup = sel?.kind === "group" ? sel.id : null;

  return (
    <div className="dashboard-chart muscle-map">
      <div className="goal-row">
        <span className="dashboard-chart__label">Muscle balance</span>
        <span className="muted">12-week progress</span>
      </div>

      {snap.untaggedCount > 0 && snap.exercises.length > 0 && (
        <p className="muted">
          {snap.untaggedCount} exercise{snap.untaggedCount === 1 ? "" : "s"} still need a muscle group.
        </p>
      )}

      <svg viewBox="0 0 250 236" className="muscle-map__svg" role="group" aria-label="Front and back body map shaded by progress">
        <Silhouette ox={0} />
        <Silhouette ox={130} />
        {regions(FRONT, 0)}
        {regions(BACK, 130)}
        <text x="60" y="230" textAnchor="middle" fontSize="11" fill="var(--text-muted)">Front</text>
        <text x="190" y="230" textAnchor="middle" fontSize="11" fill="var(--text-muted)">Back</text>
      </svg>

      <div className="muscle-map__legend">
        <span><i style={{ background: "var(--success)" }} />Ahead</span>
        <span><i style={{ background: "var(--accent)" }} />On pace</span>
        <span><i style={{ background: "var(--danger)" }} />Lagging</span>
        <span><i className="muscle-map__nodata" />No data</span>
        <span><i style={{ background: "var(--accent)", opacity: 0.5 }} />Lighter = provisional</span>
      </div>

      <div className="muscle-map__groups">
        {GROUP_ORDER.map((g) => {
          const v = snap.groups[g];
          return (
            <button
              key={g}
              type="button"
              className={selGroup === g ? "muscle-map__group muscle-map__group--on" : "muscle-map__group"}
              onClick={() => setSel(selGroup === g ? null : { kind: "group", id: g })}
            >
              <span>{MUSCLE_GROUPS[g].label}{snap.groupsProvisional[g] ? " (early)" : ""}</span>
              <strong style={{ color: v === null ? undefined : FILL[standing(v, snap.average)] }}>{fmt(v)}</strong>
            </button>
          );
        })}
      </div>

      <div className="muscle-map__detail">
        {selSub && (
          <>
            <div className="goal-row">
              <strong>{SUB_LABELS[selSub]}</strong>
              <strong>{fmt(snap.sub[selSub]?.pct ?? null)}</strong>
            </div>
            {snap.sub[selSub] ? (
              <>
                <p className="muted">
                  All-muscle average {fmt(snap.average)} · {((snap.sub[selSub]!.pct - (snap.average ?? 0)) >= 0 ? "+" : "")}
                  {(snap.sub[selSub]!.pct - (snap.average ?? 0)).toFixed(1)} pts vs average
                </p>
                {snap.sub[selSub]!.provisional && (
                  <p className="muted">Provisional: based on only a few sessions, so it may shift. It becomes established once an exercise has 4 sessions in the last 12 weeks.</p>
                )}
                <ul className="muscle-map__list">
                  {snap.sub[selSub]!.contributions.map((c, i) => (
                    <li key={i}>
                      <span>{c.name}{c.weight < 1 ? " (secondary)" : ""} · {c.sessions} sessions</span>
                      <span>{fmt(c.pct)}</span>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="muted">No data yet. Tag an exercise to this muscle and log it at least twice, two weeks apart.</p>
            )}
          </>
        )}
        {selGroup && (
          <>
            <div className="goal-row">
              <strong>{MUSCLE_GROUPS[selGroup].label}</strong>
              <strong>{fmt(snap.groups[selGroup])}</strong>
            </div>
            <ul className="muscle-map__list">
              {(MUSCLE_GROUPS[selGroup].subs as readonly Subgroup[]).map((s) => (
                <li key={s}>
                  <button type="button" onClick={() => setSel({ kind: "sub", id: s })}>{SUB_LABELS[s]}</button>
                  <span>{fmt(snap.sub[s]?.pct ?? null)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
        {!sel && <p className="muted">Tap a muscle or a group. Colors compare each muscle with your all-muscle average ({fmt(snap.average)}); within 2 points counts as on pace.</p>}
      </div>

      <button type="button" className="muscle-map__tag-btn" onClick={() => setTagging(true)}>
        {snap.exercises.length === 0 ? "Log lifts to start tagging" : "Tag exercises by muscle"}
      </button>

      {tagging && (
        <TagExercisesSheet
          exercises={snap.exercises}
          onClose={() => setTagging(false)}
          onChanged={load}
        />
      )}
    </div>
  );
}
