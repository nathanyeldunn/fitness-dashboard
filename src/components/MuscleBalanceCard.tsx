import { useEffect, useState } from "react";
import { getMuscleSnapshot, type MuscleSnapshot } from "../lib/db/muscleData";
import {
  GROUP_ORDER,
  MUSCLE_GROUPS,
  SUB_LABELS,
  groupOf,
  standing,
  type MuscleGroup,
  type Subgroup,
} from "../lib/muscles";
import { TagExercisesSheet } from "./TagExercisesSheet";
import { BACK, FILL, FRONT, Silhouette, fmt, type Shape } from "./muscleMapShapes";

type Selection = { kind: "group"; id: MuscleGroup } | { kind: "sub"; id: Subgroup } | null;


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
