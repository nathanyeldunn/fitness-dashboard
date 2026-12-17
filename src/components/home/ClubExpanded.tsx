import { useEffect, useState } from "react";
import { db } from "../../lib/db/database";
import { getStrengthSnapshot, type StrengthSnapshot } from "../../lib/db/strengthData";
import { LIFT_LABELS } from "../../lib/lifts";
import { BIG_3, CLUB_BASE, MILESTONE_STEP, achievedMilestone, milestoneProgress, nextMilestone, roundTo5 } from "../../lib/strength";
import { Barbell } from "../Barbell";
import { LineChart } from "../LineChart";
import { useClubCelebration } from "../useClubCelebration";
import { ExpandedShell } from "./ExpandedShell";

const LIFT_COLOR = { squat: "var(--accent)", bench: "var(--chart-2)", deadlift: "var(--chart-3)", ohp: "var(--chart-4)" } as const;

interface TotalPoint {
  date: string;
  value: number;
}

/** Big 3 training-max total after each logged training max (latest per lift, missing lifts count as 0, like the club total). */
async function loadTotals(): Promise<TotalPoint[]> {
  const rows = (await db.trainingMaxes.toArray()).filter((t) => (BIG_3 as readonly string[]).includes(t.lift)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const latest: Record<string, number> = {};
  const out: TotalPoint[] = [];
  for (const r of rows) {
    latest[r.lift] = roundTo5(r.value);
    const value = BIG_3.reduce((s, l) => s + (latest[l] ?? 0), 0);
    const date = r.createdAt.slice(0, 10);
    if (out.length > 0 && out[out.length - 1].date === date) out[out.length - 1].value = value;
    else out.push({ date, value });
  }
  return out;
}

function fmtDate(d: string): string {
  return new Date(`${d}T00:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

/** Expanded view of the 1000 lb club widget: total, progress, the three barbells, total over time and milestone dates. */
export function ClubExpanded({ onBack }: { onBack: () => void }) {
  const [snap, setSnap] = useState<StrengthSnapshot | null>(null);
  const [totals, setTotals] = useState<TotalPoint[]>([]);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([getStrengthSnapshot(), loadTotals()]).then(([s, t]) => {
      if (cancelled) return;
      setSnap(s);
      setTotals(t);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const celebration = useClubCelebration(snap ? snap.trainingMaxTotal : null);

  if (!snap) return <ExpandedShell title="1000 lb club" onBack={onBack}>{null}</ExpandedShell>;

  const empty = BIG_3.every((l) => snap.trainingMax[l] === null);
  const total = snap.trainingMaxTotal;
  const target = nextMilestone(total);
  const toGo = target - total;
  const title = total >= CLUB_BASE ? `${achievedMilestone(total).toLocaleString()} lb club` : "1000 lb club";

  // First date the total reached each milestone.
  const reached: { milestone: number; date: string }[] = [];
  for (let m = CLUB_BASE; m <= achievedMilestone(total); m += MILESTONE_STEP) {
    const hit = totals.find((p) => p.value >= m);
    if (hit) reached.push({ milestone: m, date: hit.date });
  }

  return (
    <ExpandedShell title={title} onBack={onBack}>
      {celebration}
      <div className="expanded__body">
        {empty ? (
          <section className="expanded__card">
            <span className="muted">No lift data yet. Log or test your squat, bench and deadlift.</span>
          </section>
        ) : (
          <>
            <section className="expanded__card">
              <div className="expanded__row">
                <span className="muted">Big 3 training max total</span>
                <span className="cw__pill">{toGo} lb to go</span>
              </div>
              <div className="wte__big">
                {total.toLocaleString()} <span className="muted" style={{ fontSize: 14, fontWeight: 400 }}>/ {target.toLocaleString()} lb</span>
              </div>
              <div className="pw__bar">
                <i style={{ width: `${milestoneProgress(total) * 100}%`, background: "var(--accent)" }} />
              </div>
            </section>

            <section className="expanded__card">
              {BIG_3.map((l) => (
                <div key={l} className="mne__row">
                  <div className="expanded__row">
                    <span style={{ color: LIFT_COLOR[l] }}>{LIFT_LABELS[l]}</span>
                    <span className="muted">{snap.trainingMax[l] !== null ? `${snap.trainingMax[l]} lb` : "No data yet"}</span>
                  </div>
                  <Barbell weight={snap.trainingMax[l] ?? 0} color={LIFT_COLOR[l]} label={LIFT_LABELS[l]} />
                </div>
              ))}
              <span className="muted mne__note">Latest training max per lift, to the nearest 5 lb.</span>
            </section>

            {totals.length >= 2 && (
              <section className="expanded__card">
                <span className="muted">Total over time</span>
                <LineChart
                  series={[{ key: "total", label: "Total", color: "var(--accent)", points: totals }]}
                  yAxisLabel="lb"
                  formatValue={(v) => String(Math.round(v))}
                />
              </section>
            )}

            <section className="expanded__card">
              <span className="muted">Milestones</span>
              {reached.map((r) => (
                <div key={r.milestone} className="expanded__row">
                  <span>{r.milestone === CLUB_BASE ? "1,000 lb club" : `${r.milestone.toLocaleString()} lb`}</span>
                  <span className="muted">{fmtDate(r.date)}</span>
                </div>
              ))}
              <div className="expanded__row">
                <span className="muted">{target === CLUB_BASE ? "1,000 lb club" : `${target.toLocaleString()} lb`}</span>
                <span className="muted">{toGo} lb to go</span>
              </div>
            </section>
          </>
        )}
      </div>
    </ExpandedShell>
  );
}
