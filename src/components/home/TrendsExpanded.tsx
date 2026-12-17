import { useEffect, useState } from "react";
import { addDaysISO, todayISO, weekdayOfISO } from "../../lib/dateUtils";
import { getAllBodyWeightEntries } from "../../lib/db/bodyWeight";
import { getCompletedTrainingDaysInRange } from "../../lib/db/calendar";
import { getAllFoodLogEntries } from "../../lib/db/nutrition";
import { computeRollingAverageSeries, groupCaloriesByDay, groupProteinByDay, indexToPercentChange, lastDays, type SeriesPoint } from "../../lib/trendSeries";
import { BarChart, type BarPoint } from "../BarChart";
import { LineChart } from "../LineChart";
import { ExpandedShell } from "./ExpandedShell";

type MetricKey = "bodyweightAvg" | "bodyweight" | "protein" | "calories";
type Range = "30" | "90" | "all";

interface MetricDef {
  label: string;
  unit: string;
  color: string;
  decimals: number;
  /** Weight metrics report the latest value; daily intake metrics report the average over the range. */
  kind: "level" | "average";
}

const METRICS: Record<MetricKey, MetricDef> = {
  bodyweightAvg: { label: "7-day avg weight", unit: "lb", color: "var(--accent)", decimals: 1, kind: "level" },
  bodyweight: { label: "Bodyweight", unit: "lb", color: "var(--series-bodyweight)", decimals: 1, kind: "level" },
  protein: { label: "Protein", unit: "g", color: "var(--chart-3)", decimals: 0, kind: "average" },
  calories: { label: "Calories", unit: "kcal", color: "var(--warning)", decimals: 0, kind: "average" },
};
const KEYS = Object.keys(METRICS) as MetricKey[];
const RANGES: { id: Range; label: string }[] = [
  { id: "30", label: "30 days" },
  { id: "90", label: "90 days" },
  { id: "all", label: "All time" },
];
const WEEKS = 8;

type AllSeries = Record<MetricKey, SeriesPoint[]>;

function mean(points: SeriesPoint[]): number | null {
  return points.length === 0 ? null : points.reduce((s, p) => s + p.value, 0) / points.length;
}

function summary(key: MetricKey, all: SeriesPoint[], range: Range, today: string): string {
  const def = METRICS[key];
  const days = range === "all" ? null : Number(range);
  const pts = days === null ? all : lastDays(all, today, days);
  if (pts.length === 0) return "No data in this range";
  const fmt = (v: number) => v.toFixed(def.decimals);
  const dir = (d: number) => `${d < 0 ? "down" : "up"} ${fmt(Math.abs(d))}`;
  if (def.kind === "level") {
    const last = pts[pts.length - 1].value;
    const d = last - pts[0].value;
    return `${fmt(last)} ${def.unit}${pts.length > 1 && Number(fmt(Math.abs(d))) !== 0 ? ` · ${dir(d)}` : ""}`;
  }
  const avg = mean(pts) as number;
  let tail = "";
  if (days !== null) {
    const prev = lastDays(all, addDaysISO(today, -days), days);
    const pa = mean(prev);
    if (pa !== null && Number(fmt(Math.abs(avg - pa))) !== 0) tail = ` · ${dir(avg - pa)} vs previous ${days} days`;
  }
  return `avg ${fmt(avg)} ${def.unit}${tail}`;
}

/** Expanded view of the Trend overlay widget (replaces the old Trends tab's chart section): overlay any metrics over a range, plus workouts per week. */
export function TrendsExpanded({ onBack }: { onBack: () => void }) {
  const [data, setData] = useState<AllSeries | null>(null);
  const [weekly, setWeekly] = useState<BarPoint[] | null>(null);
  const [selected, setSelected] = useState<Set<MetricKey>>(new Set(["bodyweightAvg", "protein"]));
  const [range, setRange] = useState<Range>("90");

  useEffect(() => {
    let cancelled = false;
    async function run() {
      const [weights, foods] = await Promise.all([getAllBodyWeightEntries(), getAllFoodLogEntries()]);
      const series: AllSeries = {
        bodyweightAvg: computeRollingAverageSeries(weights),
        bodyweight: weights.map((e) => ({ date: e.loggedDate, value: e.weightLbs })).sort((a, b) => a.date.localeCompare(b.date)),
        protein: groupProteinByDay(foods),
        calories: groupCaloriesByDay(foods),
      };
      const today = todayISO();
      const thisWeekStart = addDaysISO(today, -weekdayOfISO(today));
      const starts = Array.from({ length: WEEKS }, (_, i) => addDaysISO(thisWeekStart, -7 * (WEEKS - 1 - i)));
      const counts = await Promise.all(starts.map((s) => getCompletedTrainingDaysInRange(s, addDaysISO(s, 6))));
      if (cancelled) return;
      setData(series);
      setWeekly(starts.map((s, i) => ({ label: s, value: counts[i] })));
    }
    void run();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!data || !weekly) return <ExpandedShell title="Trends" onBack={onBack}>{null}</ExpandedShell>;

  const today = todayISO();
  const keys = KEYS.filter((k) => selected.has(k));
  const indexed = new Set(keys.map((k) => METRICS[k].unit)).size > 1;
  const windowed = (k: MetricKey) => (range === "all" ? data[k] : lastDays(data[k], today, Number(range)));
  const series = keys.map((k) => ({ key: k, label: METRICS[k].label, color: METRICS[k].color, points: indexed ? indexToPercentChange(windowed(k)) : windowed(k) }));
  const yAxisLabel = indexed ? "% change from start of range" : keys.length > 0 ? METRICS[keys[0]].unit : "";

  const toggle = (k: MetricKey) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });

  return (
    <ExpandedShell title="Trends" onBack={onBack}>
      <div className="expanded__body">
        <div className="bwe__chips tre__chips">
          {KEYS.map((k) => (
            <button key={k} type="button" className={selected.has(k) ? "bwe__chip bwe__chip--on" : "bwe__chip"} aria-pressed={selected.has(k)} onClick={() => toggle(k)}>
              <i className="bm__dot" style={{ background: METRICS[k].color }} />
              {METRICS[k].label}
            </button>
          ))}
        </div>
        <div className="bwe__chips">
          {RANGES.map((r) => (
            <button key={r.id} type="button" className={range === r.id ? "bwe__chip bwe__chip--on" : "bwe__chip"} onClick={() => setRange(r.id)}>
              {r.label}
            </button>
          ))}
        </div>

        <section className="expanded__card">
          {keys.length === 0 ? (
            <span className="muted">Pick one or more metrics above to chart them.</span>
          ) : (
            <>
              {indexed && <span className="muted mne__note">Different units, shown as % change from the start of the range.</span>}
              <LineChart series={series} yAxisLabel={yAxisLabel} formatValue={(v) => (indexed ? `${v > 0 ? "+" : ""}${v}%` : String(v))} />
            </>
          )}
        </section>

        {keys.length > 0 && (
          <section className="expanded__card">
            {keys.map((k) => (
              <div key={k} className="expanded__row">
                <span>
                  <i className="bm__dot" style={{ background: METRICS[k].color }} />
                  {METRICS[k].label}
                </span>
                <span className="muted tre__sum">{summary(k, data[k], range, today)}</span>
              </div>
            ))}
          </section>
        )}

        <section className="expanded__card">
          <div className="expanded__row">
            <b>Workouts per week</b>
            <span className="muted">Last {WEEKS} weeks</span>
          </div>
          <BarChart points={weekly} startLabel={weekly[0]?.label} endLabel={weekly[weekly.length - 1]?.label} />
        </section>
      </div>
    </ExpandedShell>
  );
}
