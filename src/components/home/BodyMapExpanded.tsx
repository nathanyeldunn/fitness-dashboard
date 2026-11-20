import { useEffect, useState } from "react";
import { getMuscleSnapshot, type MuscleSnapshot } from "../../lib/db/muscleData";
import { ALL_SUBS, GROUP_ORDER, MUSCLE_GROUPS, SUB_LABELS, groupOf, standing, type MuscleGroup, type Subgroup } from "../../lib/muscles";
import { BACK, FILL, FRONT, Silhouette, fmt, type Shape } from "../muscleMapShapes";
import { TagExercisesSheet } from "../TagExercisesSheet";
import { ExpandedShell } from "./ExpandedShell";

type Selection = { kind: "group"; id: MuscleGroup } | { kind: "sub"; id: Subgroup } | null;

/** Expanded view of the Body map widget: tappable front/back map, group chips, per-muscle detail and exercise tagging. */
export function BodyMapExpanded({ onBack }: { onBack: () => void }) {
  const [snap, setSnap] = useState<MuscleSnapshot | null>(null);
  const [sel, setSel] = useState<Selection>(null);
  const [tagging, setTagging] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void getMuscleSnapshot().then((s) => !cancelled && setSnap(s));
    return () => {
      cancelled = true;
    };
  }, [version]);

  if (!snap) return <ExpandedShell title="Body map" onBack={onBack}>{null}</ExpandedShell>;

  const activeGroup: MuscleGroup | null = sel ? (sel.kind === "group" ? sel.id : groupOf(sel.id)) : null;
  const std = (s: Subgroup) => standing(snap.sub[s]?.pct ?? null, snap.average);
  const counts = { ahead: 0, even: 0, lagging: 0 };
  for (const s of ALL_SUBS) {
    const st = std(s);
    if (st !== "none") counts[st]++;
  }
  const hasData = ALL_SUBS.some((s) => snap.sub[s] !== null);
  const selSub = sel?.kind === "sub" ? sel.id : null;
  const selGroup = sel?.kind === "group" ? sel.id : null;

  function regions(shapes: Shape[], ox: number) {
    return shapes.flatMap((sh) => {
      const dim = activeGroup !== null && groupOf(sh.sub) !== activeGroup;
      const status = std(sh.sub);
      const chosen = selSub === sh.sub;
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

  const closeTagging = () => {
    setTagging(false);
    setVersion((v) => v + 1);
  };

  return (
    <ExpandedShell title="Body map" onBack={onBack}>
      <div className="expanded__body">
        <section className="expanded__card">
          <div className="expanded__row">
            <span>Muscle progress</span>
            <span className="muted">12 weeks{snap.average !== null ? ` · avg ${fmt(snap.average)}` : ""}</span>
          </div>
          {hasData && (
            <div className="bme__counts">
              <span><i className="bm__dot" style={{ background: FILL.ahead }} />Ahead {counts.ahead}</span>
              <span><i className="bm__dot" style={{ background: FILL.even }} />Even {counts.even}</span>
              <span><i className="bm__dot" style={{ background: FILL.lagging }} />Lagging {counts.lagging}</span>
            </div>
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
            <span><i style={{ background: "var(--accent)" }} />Even</span>
            <span><i style={{ background: "var(--danger)" }} />Lagging</span>
            <span><i className="muscle-map__nodata" />No data</span>
            <span><i style={{ background: "var(--accent)", opacity: 0.5 }} />Lighter = early</span>
          </div>
        </section>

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

        <section className="expanded__card">
          {selSub && (
            <>
              <div className="expanded__row">
                <strong>{SUB_LABELS[selSub]}</strong>
                <strong>{fmt(snap.sub[selSub]?.pct ?? null)}</strong>
              </div>
              {snap.sub[selSub] ? (
                <>
                  <span className="muted">
                    {`${snap.sub[selSub]!.pct - (snap.average ?? 0) >= 0 ? "+" : ""}${(snap.sub[selSub]!.pct - (snap.average ?? 0)).toFixed(1)} pts vs your average of ${fmt(snap.average)}`}
                  </span>
                  {snap.sub[selSub]!.provisional && (
                    <span className="muted mne__note">Provisional: based on only a few sessions, so it may shift. It becomes established once an exercise has 4 sessions in the last 12 weeks.</span>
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
                <span className="muted">No data yet. Tag an exercise to this muscle and log it at least twice, two weeks apart.</span>
              )}
            </>
          )}
          {selGroup && (
            <>
              <div className="expanded__row">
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
          {!sel && <span className="muted">Tap a muscle or a group. Colors compare each muscle with your all-muscle average ({fmt(snap.average)}); within 2 points counts as even.</span>}
        </section>

        {snap.untaggedCount > 0 && snap.exercises.length > 0 && (
          <span className="muted mne__note">
            {snap.untaggedCount} exercise{snap.untaggedCount === 1 ? "" : "s"} still need a muscle group.
          </span>
        )}
        <button type="button" className="bme__tag" onClick={() => setTagging(true)}>
          {snap.exercises.length === 0 ? "Log lifts to start tagging" : "Tag exercises by muscle"}
        </button>
      </div>

      {tagging && <TagExercisesSheet exercises={snap.exercises} onClose={closeTagging} onChanged={() => setVersion((v) => v + 1)} />}
    </ExpandedShell>
  );
}
