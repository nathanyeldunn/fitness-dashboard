import { useEffect, useState } from "react";
import { todayISO } from "../../lib/dateUtils";
import { deleteBodyWeightEntry, getAllBodyWeightEntries, logBodyWeight } from "../../lib/db/bodyWeight";
import type { BodyWeightEntryRecord } from "../../lib/db/schema";
import { buildTrend, spanChange, trailingAverage, weeklyChange, type WeightPoint } from "../../lib/bodyweightTrend";
import { LineChart } from "../LineChart";
import { DateStepper } from "./DateStepper";
import { useEmbeddedDate } from "./embedded";
import { ExpandedShell } from "./ExpandedShell";
import { GoalModeCard } from "./GoalModeCard";
import { emitHomeDataChanged } from "./dataBus";

const RANGES: { label: string; days: number | null }[] = [
  { label: "7d", days: 7 },
  { label: "30d", days: 30 },
  { label: "90d", days: 90 },
  { label: "All", days: null },
];

function fmtDate(d: string): string {
  return new Date(`${d}T00:00:00Z`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
}

/** Expanded view of the Bodyweight widget: weigh in for any day, the 7-day average, a range chart and the full history. */
export function BodyweightExpanded({ onBack }: { onBack: () => void }) {
  const embeddedDate = useEmbeddedDate();
  const [date, setDate] = useState(embeddedDate ?? todayISO());
  const [all, setAll] = useState<BodyWeightEntryRecord[] | null>(null);
  const [input, setInput] = useState("");
  const [range, setRange] = useState(30);
  const [confirmDate, setConfirmDate] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void getAllBodyWeightEntries().then((e) => !cancelled && setAll(e));
    return () => {
      cancelled = true;
    };
  }, [version]);

  const dayEntry = all?.find((e) => e.loggedDate === date);
  useEffect(() => {
    setInput(dayEntry ? String(dayEntry.weightLbs) : "");
    setConfirmDate(null);
  }, [date, dayEntry?.weightLbs]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!all) return <ExpandedShell title="Bodyweight" onBack={onBack}>{null}</ExpandedShell>;

  const points: WeightPoint[] = all.map((e) => ({ date: e.loggedDate, lbs: e.weightLbs }));
  const avg = trailingAverage(points, date, 7);
  const change = weeklyChange(points, date);
  const first = all[0]?.loggedDate ?? date;
  const spanDays = range === 0 ? Math.max(2, Math.round((new Date(`${date}T00:00:00Z`).getTime() - new Date(`${first}T00:00:00Z`).getTime()) / 86400000) + 1) : range;
  const trend = buildTrend(points, date, spanDays);
  const span = spanChange(trend);
  const raws = trend.map((p) => p.raw);
  const value = parseFloat(input);
  const canSave = Number.isFinite(value) && value > 0 && value !== dayEntry?.weightLbs;
  const history = [...all].reverse();

  const refresh = () => {
    setVersion((v) => v + 1);
    emitHomeDataChanged();
  };
  async function save() {
    if (!canSave) return;
    await logBodyWeight(date, value);
    refresh();
  }

  return (
    <ExpandedShell title="Bodyweight" onBack={onBack}>
      <div className="expanded__body">
        <DateStepper date={date} onChange={setDate} />

        <section className="expanded__card">
          <span className="muted">Weigh-in</span>
          <div className="wte__big">
            {dayEntry ? dayEntry.weightLbs : "—"} <span className="muted" style={{ fontSize: 14, fontWeight: 400 }}>lb</span>
          </div>
          <span className="muted">
            {avg != null ? `7-day avg ${avg}` : "No weigh-ins yet"}
            {change != null ? ` · ${change === 0 ? "no change" : `${change < 0 ? "down" : "up"} ${Math.abs(change)}`} this week` : ""}
          </span>
          <form
            className="we__custom"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <input type="number" inputMode="decimal" min="0" step="0.1" placeholder="lb" aria-label="Weight in pounds" value={input} onChange={(e) => setInput(e.target.value)} />
            <button type="submit" className="expanded__primary" disabled={!canSave}>
              {dayEntry ? "Update" : "Save"}
            </button>
          </form>
        </section>

        <GoalModeCard version={version} />

        <section className="expanded__card">
          <div className="bwe__chips">
            {RANGES.map((r) => {
              const v = r.days ?? 0;
              return (
                <button key={r.label} type="button" className={range === v ? "bwe__chip bwe__chip--on" : "bwe__chip"} onClick={() => setRange(v)}>
                  {r.label}
                </button>
              );
            })}
          </div>
          {trend.length < 2 ? (
            <span className="muted">Log a few weigh-ins to see a trend.</span>
          ) : (
            <LineChart
              series={[
                { key: "raw", label: "Weigh-in", color: "var(--series-weighin)", points: trend.map((p) => ({ date: p.date, value: p.raw })) },
                { key: "avg", label: "7-day avg", color: "var(--series-average)", points: trend.map((p) => ({ date: p.date, value: p.avg })) },
              ]}
              yAxisLabel="lbs"
              formatValue={(v) => String(Math.round(v * 10) / 10)}
            />
          )}
        </section>

        {trend.length >= 2 && (
          <div className="wte__stats">
            <section className="expanded__card">
              <span className="muted">Change, avg</span>
              <div className="wte__stat">{span == null ? "—" : span === 0 ? "none" : `${span < 0 ? "down" : "up"} ${Math.abs(span)} lb`}</div>
            </section>
            <section className="expanded__card">
              <span className="muted">Low / high</span>
              <div className="wte__stat">
                {Math.min(...raws)} / {Math.max(...raws)}
              </div>
            </section>
          </div>
        )}

        <section className="expanded__card">
          <span className="muted">History</span>
          {history.length === 0 && <p className="muted">No weigh-ins yet. Enter your first weight above and the average and trend start after a few entries.</p>}
          {history.map((e) => (
            <div key={e.id} className="expanded__row">
              <button type="button" className="link-button" style={{ color: "var(--text)" }} onClick={() => setDate(e.loggedDate)}>
                {fmtDate(e.loggedDate)}
              </button>
              {confirmDate === e.loggedDate ? (
                <span>
                  <button
                    type="button"
                    className="link-button lf__remove"
                    onClick={() =>
                      void deleteBodyWeightEntry(e.loggedDate).then(() => {
                        setConfirmDate(null);
                        refresh();
                      })
                    }
                  >
                    Remove
                  </button>{" "}
                  <button type="button" className="link-button" onClick={() => setConfirmDate(null)}>
                    Cancel
                  </button>
                </span>
              ) : (
                <span className="muted">
                  {e.weightLbs} lb ·{" "}
                  <button type="button" className="link-button lf__remove" onClick={() => setConfirmDate(e.loggedDate)}>
                    Remove
                  </button>
                </span>
              )}
            </div>
          ))}
        </section>
      </div>
    </ExpandedShell>
  );
}
