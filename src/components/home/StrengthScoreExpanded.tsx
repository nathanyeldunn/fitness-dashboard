import { useEffect, useState } from "react";
import { addDaysISO, todayISO } from "../../lib/dateUtils";
import { getStrengthSnapshot, type StrengthSnapshot } from "../../lib/db/strengthData";
import { LIFT_LABELS, type CanonicalLift } from "../../lib/lifts";
import { BIG_4, dotsScore, weakestRelativeLift } from "../../lib/strength";
import { LineChart } from "../LineChart";
import { DOTS_BANDS, bandIndex } from "../OverallStrengthCard";
import { Sheet } from "../Sheet";
import { TdeeSettings } from "../TdeeSettings";
import { ExpandedShell } from "./ExpandedShell";

const LIFT_COLOR: Record<CanonicalLift, string> = { squat: "var(--accent)", bench: "var(--chart-2)", deadlift: "var(--chart-3)", ohp: "var(--chart-4)" };
const WEEKS = 8;

/** Expanded view of the Strength score widget: e1RM total and trend, DOTS with its bands, the per-lift breakdown and how it's all calculated. */
export function StrengthScoreExpanded({ onBack, onOpenBodyweight }: { onBack: () => void; onOpenBodyweight: () => void }) {
  const [snap, setSnap] = useState<StrengthSnapshot | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void getStrengthSnapshot().then((s) => !cancelled && setSnap(s));
    return () => {
      cancelled = true;
    };
  }, [version]);

  if (!snap) return <ExpandedShell title="Strength score" onBack={onBack}>{null}</ExpandedShell>;

  const total = snap.fullTotal;
  const delta = total !== null && snap.fullTotal30dAgo !== null ? total - snap.fullTotal30dAgo : null;
  const weakest = weakestRelativeLift(snap.current);
  const maxLift = Math.max(1, ...BIG_4.map((l) => snap.current[l] ?? 0));
  const dots = total !== null && snap.bodyweightLbs !== null && snap.sex !== null ? dotsScore(total, snap.bodyweightLbs, snap.sex) : null;
  const band = dots !== null ? bandIndex(dots) : null;
  const today = todayISO();
  const points = snap.sparkline
    .map((v, i) => ({ v, date: addDaysISO(today, -7 * (WEEKS - 1 - i)) }))
    .filter((p): p is { v: number; date: string } => p.v !== null)
    .map((p) => ({ date: p.date, value: p.v }));
  const missing = BIG_4.filter((l) => l !== "ohp" && snap.current[l] === null).map((l) => LIFT_LABELS[l]);
  const closeProfile = () => {
    setProfileOpen(false);
    setVersion((v) => v + 1);
  };

  return (
    <ExpandedShell title="Strength score" onBack={onBack}>
      <div className="expanded__body">
        <section className="expanded__card">
          <div className="expanded__row">
            <span className="muted">Big 3 e1RM total</span>
            {delta !== null && <span style={{ color: delta >= 0 ? "var(--success)" : "var(--danger)" }}>{`${delta >= 0 ? "+" : "−"}${Math.abs(delta)} lb / 30d`}</span>}
          </div>
          {total === null ? (
            <span className="muted">Log squat, bench and deadlift working sets to see your total. Missing: {missing.join(", ")}.</span>
          ) : (
            <>
              <div className="wte__big">
                {total} <span className="muted" style={{ fontSize: 14, fontWeight: 400 }}>lb</span>
              </div>
              {points.length >= 2 && (
                <LineChart series={[{ key: "total", label: "e1RM total", color: "var(--accent)", points }]} yAxisLabel="lb" formatValue={(v) => String(Math.round(v))} />
              )}
            </>
          )}
        </section>

        {total !== null && (
          <section className="expanded__card">
            <div className="expanded__row">
              <span>DOTS</span>
              {dots !== null ? <b className="wte__stat">{dots.toFixed(1)}</b> : null}
            </div>
            {dots !== null && band !== null ? (
              <>
                <span className="muted">
                  {DOTS_BANDS[band].label} band: {DOTS_BANDS[band].note.toLowerCase()}
                </span>
                <span className="muted mne__note">Based on your 7-day average bodyweight ({snap.bodyweightLbs} lb) and the sex in your profile.</span>
              </>
            ) : snap.sex === null ? (
              <button type="button" className="expanded__row expanded__linkrow" onClick={() => setProfileOpen(true)}>
                <span>Set your sex in your profile</span>
                <span className="muted">›</span>
              </button>
            ) : (
              <button type="button" className="expanded__row expanded__linkrow" onClick={onOpenBodyweight}>
                <span>Log your bodyweight</span>
                <span className="muted">›</span>
              </button>
            )}
          </section>
        )}

        <section className="expanded__card">
          <span className="muted">By lift</span>
          {BIG_4.map((l) => (
            <div key={l} className="mne__row">
              <div className="expanded__row">
                <span style={{ color: LIFT_COLOR[l] }}>{LIFT_LABELS[l]}</span>
                <span className="muted">{snap.current[l] ?? "—"}</span>
              </div>
              <div className="pw__bar">
                <i style={{ width: `${((snap.current[l] ?? 0) / maxLift) * 100}%`, background: weakest === l ? "var(--warning)" : LIFT_COLOR[l] }} />
              </div>
            </div>
          ))}
          {weakest && <span className="muted mne__note">{LIFT_LABELS[weakest]} is your relative weak point compared with typical lift proportions.</span>}
        </section>

        <section className="expanded__card">
          <span className="muted">DOTS bands</span>
          {DOTS_BANDS.map((b, i) => (
            <div key={b.label} className="expanded__row" style={band === i ? { color: "var(--accent)" } : undefined}>
              <span style={{ whiteSpace: "nowrap" }}>{b.label}</span>
              <span className="muted" style={band === i ? { color: "var(--accent)" } : { textAlign: "right" }}>
                {band === i ? `${b.note}. You are here` : b.note}
              </span>
            </div>
          ))}
          <span className="muted mne__note">A rough community guide, not an official standard. Use the trend over time to see progress.</span>
        </section>

        <section className="expanded__card">
          <span className="muted">How this is calculated</span>
          <p className="mne__note muted">
            e1RM total is your current estimated one-rep max for squat, bench and deadlift added together. Each lift's number is your best from the latest 4 weeks you trained it, so a break keeps your last real number and old peaks drop off.
          </p>
          <p className="mne__note muted">
            DOTS adjusts that total for bodyweight (7-day average) so it can be compared as you gain or lose weight. A higher score means you're stronger for your size. It goes up when your total rises, or when your bodyweight drops while your total holds.
          </p>
        </section>
      </div>

      {profileOpen && (
        <Sheet onClose={closeProfile}>
          <div className="progressive-overload-sheet__header">
            <h2>Profile</h2>
            <button type="button" className="link-button" onClick={closeProfile}>
              Done
            </button>
          </div>
          <TdeeSettings />
        </Sheet>
      )}
    </ExpandedShell>
  );
}
