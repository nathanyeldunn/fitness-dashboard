import { useEffect, useState } from "react";
import { getMuscleSnapshot, type MuscleSnapshot } from "../../lib/db/muscleData";
import { getWeeklyVolume, type VolumeWeek } from "../../lib/db/weeklyVolume";
import { GROUP_ORDER, MUSCLE_GROUPS } from "../../lib/muscles";
import { TagExercisesSheet } from "../TagExercisesSheet";
import { ExpandedShell } from "./ExpandedShell";

type View = "current" | "previous" | "four";

const VIEWS: { id: View; label: string }[] = [
  { id: "current", label: "Last 7 days" },
  { id: "previous", label: "Previous 7" },
  { id: "four", label: "4 weeks" },
];

function lb(n: number): string {
  return Math.round(n).toLocaleString();
}

function dayLabel(iso: string): string {
  return new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function change(now: number, before: number, unit: string, pct: boolean): string | null {
  if (before <= 0) return null;
  const diff = now - before;
  const sign = diff >= 0 ? "+" : "−";
  return pct ? `${sign}${Math.abs(Math.round((diff / before) * 100))}% vs previous` : `${sign}${Math.abs(Math.round(diff))} ${unit} vs previous`;
}

/** Expanded view of the Weekly volume widget: tonnage and hard sets over 7-day windows, split by muscle group, with a 4-week trend. */
export function WeeklyVolumeExpanded({ onBack }: { onBack: () => void }) {
  const [weeks, setWeeks] = useState<VolumeWeek[] | null>(null);
  const [snap, setSnap] = useState<MuscleSnapshot | null>(null);
  const [view, setView] = useState<View>("current");
  const [tagging, setTagging] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([getWeeklyVolume(), getMuscleSnapshot()]).then(([w, s]) => {
      if (cancelled) return;
      setWeeks(w);
      setSnap(s);
    });
    return () => {
      cancelled = true;
    };
  }, [version]);

  if (!weeks || !snap) return <ExpandedShell title="Weekly volume" onBack={onBack}>{null}</ExpandedShell>;

  const chips = (
    <div className="bwe__chips">
      {VIEWS.map((v) => (
        <button key={v.id} type="button" className={view === v.id ? "bwe__chip bwe__chip--on" : "bwe__chip"} onClick={() => setView(v.id)}>
          {v.label}
        </button>
      ))}
    </div>
  );

  const closeTagging = () => {
    setTagging(false);
    setVersion((v) => v + 1);
  };
  const tagSheet = tagging && <TagExercisesSheet exercises={snap.exercises} onClose={closeTagging} onChanged={() => setVersion((v) => v + 1)} />;

  if (weeks.every((w) => w.tonnage === 0 && w.hardSets === 0)) {
    return (
      <ExpandedShell title="Weekly volume" onBack={onBack}>
        <div className="expanded__body">
          <section className="expanded__card">
            <span className="muted">No weighted sets logged in the last 4 weeks.</span>
          </section>
        </div>
      </ExpandedShell>
    );
  }

  if (view === "four") {
    const ordered = [...weeks].reverse();
    const maxTon = Math.max(1, ...ordered.map((w) => w.tonnage));
    return (
      <ExpandedShell title="Weekly volume" onBack={onBack}>
        <div className="expanded__body">
          {chips}
          <section className="expanded__card">
            <span className="muted">Tonnage per week (lb)</span>
            <div className="wve__chart">
              {ordered.map((w, i) => (
                <div key={w.start} className="wve__col">
                  <span className="muted wve__val">{lb(w.tonnage)}</span>
                  <i style={{ height: `${Math.max(3, (w.tonnage / maxTon) * 100)}%`, background: i === ordered.length - 1 ? "var(--accent)" : "var(--surface-raised)" }} />
                  <span className="muted">{dayLabel(w.start)}</span>
                </div>
              ))}
            </div>
            <span className="muted mne__note">Each bar is the 7 days starting on the date shown. The blue bar is the most recent.</span>
          </section>
          <section className="expanded__card">
            <span className="muted">Hard sets per week</span>
            {ordered.map((w, i) => (
              <div key={w.start} className="expanded__row">
                <span className="muted">{dayLabel(w.start)}</span>
                {i === ordered.length - 1 ? <b>{Math.round(w.hardSets)}</b> : <span>{Math.round(w.hardSets)}</span>}
              </div>
            ))}
          </section>
        </div>
        {tagSheet}
      </ExpandedShell>
    );
  }

  const idx = view === "current" ? 0 : 1;
  const week = weeks[idx];
  const prior = weeks[idx + 1];
  const tagged = GROUP_ORDER.map((g) => ({ key: g as string, label: MUSCLE_GROUPS[g].label, ...week.groups[g] }))
    .filter((r) => r.tonnage > 0)
    .sort((a, b) => b.tonnage - a.tonnage);
  const rows = week.untagged.tonnage > 0 ? [...tagged, { key: "untagged", label: "Untagged", ...week.untagged }] : tagged;
  const maxRow = Math.max(1, ...rows.map((r) => r.tonnage));
  const tonChange = prior ? change(week.tonnage, prior.tonnage, "lb", true) : null;
  const setChange = prior ? change(week.hardSets, prior.hardSets, "sets", false) : null;
  const sub = `${dayLabel(week.start)} to ${dayLabel(week.end)}`;

  return (
    <ExpandedShell title="Weekly volume" onBack={onBack}>
      <div className="expanded__body">
        {chips}
        <span className="muted">{sub}</span>
        <div className="wte__stats">
          <section className="expanded__card">
            <span className="muted">Tonnage</span>
            <b className="wve__big">{lb(week.tonnage)}</b>
            <span className="muted mne__note">lb{tonChange ? ` · ${tonChange}` : ""}</span>
          </section>
          <section className="expanded__card">
            <span className="muted">Hard sets</span>
            <b className="wve__big">{Math.round(week.hardSets)}</b>
            <span className="muted mne__note">RPE 7+{setChange ? ` · ${setChange}` : ""}</span>
          </section>
        </div>

        <section className="expanded__card">
          <span className="muted">By muscle group</span>
          {rows.length === 0 ? (
            <span className="muted">No weighted sets logged in this window.</span>
          ) : (
            rows.map((r) => (
              <div key={r.key} className="mne__row">
                <div className="expanded__row">
                  <span>{r.label}</span>
                  <span className="muted">
                    {lb(r.tonnage)} · {Math.round((r.tonnage / week.tonnage) * 100)}% · {Math.round(r.hardSets)} sets
                  </span>
                </div>
                <div className="pw__bar">
                  <i style={{ width: `${(r.tonnage / maxRow) * 100}%`, background: r.key === "untagged" ? "var(--text-disabled, #5a5a5e)" : "var(--accent)" }} />
                </div>
              </div>
            ))
          )}
        </section>

        {snap.untaggedCount > 0 && snap.exercises.length > 0 && (
          <section className="expanded__card">
            <span className="muted">
              {snap.untaggedCount} exercise{snap.untaggedCount === 1 ? "" : "s"} still need a muscle group, so that work can show as Untagged. Tags are shared with the Body map.
            </span>
            <button type="button" className="bme__tag" onClick={() => setTagging(true)}>
              Tag exercises by muscle
            </button>
          </section>
        )}

        <section className="expanded__card">
          <span className="muted">How this is calculated</span>
          <p className="mne__note muted">
            Tonnage is weight × reps over your logged working sets. Hard sets are working sets at RPE 7 or higher. An exercise's work goes to its primary muscle group, with one third going to the secondary muscle if you set one.
          </p>
        </section>
      </div>
      {tagSheet}
    </ExpandedShell>
  );
}
