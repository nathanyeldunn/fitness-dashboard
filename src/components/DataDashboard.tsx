import { useEffect, useState } from "react";
import { getTrainingMaxHistory } from "../lib/db/trainingMaxes";
import { getAllBodyWeightEntries } from "../lib/db/bodyWeight";
import { computeDailyTotals, getAllFoodLogEntries } from "../lib/db/nutrition";
import { addDaysISO } from "../lib/dateUtils";
import type { BodyWeightEntryRecord, FoodLogEntryRecord } from "../lib/db/schema";
import { LineChart, type ChartPoint, type ChartSeries } from "./LineChart";

type MetricKey = "squat" | "bench" | "deadlift" | "ohp" | "bodyweight" | "bodyweightAvg" | "protein" | "calories";

interface MetricDef {
  label: string;
  unit: string;
  colorVar: string;
}

const METRICS: Record<MetricKey, MetricDef> = {
  squat: { label: "Squat 1RM", unit: "lbs", colorVar: "var(--series-squat)" },
  bench: { label: "Bench 1RM", unit: "lbs", colorVar: "var(--series-bench)" },
  deadlift: { label: "Deadlift 1RM", unit: "lbs", colorVar: "var(--series-deadlift)" },
  ohp: { label: "OHP 1RM", unit: "lbs", colorVar: "var(--series-ohp)" },
  bodyweight: { label: "Bodyweight", unit: "lbs", colorVar: "var(--series-bodyweight)" },
  bodyweightAvg: { label: "Bodyweight (7-day avg)", unit: "lbs", colorVar: "var(--series-bodyweightAvg)" },
  protein: { label: "Protein (daily)", unit: "g", colorVar: "var(--series-protein)" },
  calories: { label: "Calories (daily)", unit: "kcal", colorVar: "var(--series-calories)" },
};

function groupTrainingMaxByDay(rows: { value: number; createdAt: string }[]): ChartPoint[] {
  const byDay = new Map<string, { value: number; createdAt: string }>();
  for (const r of rows) {
    const day = r.createdAt.slice(0, 10);
    const existing = byDay.get(day);
    if (!existing || r.createdAt > existing.createdAt) byDay.set(day, r);
  }
  return Array.from(byDay.entries())
    .map(([date, r]) => ({ date, value: r.value }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

function computeRollingAverageSeries(entries: BodyWeightEntryRecord[]): ChartPoint[] {
  const sorted = [...entries].sort((a, b) => a.loggedDate.localeCompare(b.loggedDate));
  return sorted.map((e) => {
    const windowStart = addDaysISO(e.loggedDate, -6);
    const windowEntries = sorted.filter((x) => x.loggedDate >= windowStart && x.loggedDate <= e.loggedDate);
    const avg = windowEntries.reduce((sum, x) => sum + x.weightLbs, 0) / windowEntries.length;
    return { date: e.loggedDate, value: Math.round(avg * 10) / 10 };
  });
}

function groupFoodEntriesByDay(entries: FoodLogEntryRecord[]): Map<string, FoodLogEntryRecord[]> {
  const byDate = new Map<string, FoodLogEntryRecord[]>();
  for (const e of entries) {
    const list = byDate.get(e.loggedDate) ?? [];
    list.push(e);
    byDate.set(e.loggedDate, list);
  }
  return byDate;
}

function groupProteinByDay(entries: FoodLogEntryRecord[]): ChartPoint[] {
  return Array.from(groupFoodEntriesByDay(entries).entries())
    .map(([date, list]) => ({ date, value: Math.round(computeDailyTotals(list).protein * 10) / 10 }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

function groupCaloriesByDay(entries: FoodLogEntryRecord[]): ChartPoint[] {
  return Array.from(groupFoodEntriesByDay(entries).entries())
    .map(([date, list]) => ({ date, value: Math.round(computeDailyTotals(list).calories) }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Percent change from each series' own first logged value — used whenever the selected metrics span more than one unit, so everything shares a single axis instead of a banned dual-axis. */
function indexToPercentChange(points: ChartPoint[]): ChartPoint[] {
  if (points.length === 0) return points;
  const baseline = points[0].value;
  if (baseline === 0) return points.map((p) => ({ ...p, value: 0 }));
  return points.map((p) => ({ date: p.date, value: Math.round(((p.value - baseline) / baseline) * 1000) / 10 }));
}

export function DataDashboard() {
  const [selected, setSelected] = useState<Set<MetricKey>>(new Set());
  const [pointsByMetric, setPointsByMetric] = useState<Record<MetricKey, ChartPoint[]>>({
    squat: [],
    bench: [],
    deadlift: [],
    ohp: [],
    bodyweight: [],
    bodyweightAvg: [],
    protein: [],
    calories: [],
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      const [squat, bench, deadlift, ohp, weightEntries, foodEntries] = await Promise.all([
        getTrainingMaxHistory("squat"),
        getTrainingMaxHistory("bench"),
        getTrainingMaxHistory("deadlift"),
        getTrainingMaxHistory("ohp"),
        getAllBodyWeightEntries(),
        getAllFoodLogEntries(),
      ]);
      setPointsByMetric({
        squat: groupTrainingMaxByDay(squat),
        bench: groupTrainingMaxByDay(bench),
        deadlift: groupTrainingMaxByDay(deadlift),
        ohp: groupTrainingMaxByDay(ohp),
        bodyweight: weightEntries.map((e) => ({ date: e.loggedDate, value: e.weightLbs })),
        bodyweightAvg: computeRollingAverageSeries(weightEntries),
        protein: groupProteinByDay(foodEntries),
        calories: groupCaloriesByDay(foodEntries),
      });
      setLoading(false);
    }
    void load();
  }, []);

  function toggleMetric(key: MetricKey) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  const selectedKeys = Array.from(selected);
  const units = new Set(selectedKeys.map((k) => METRICS[k].unit));
  const indexed = units.size > 1;

  const series: ChartSeries[] = selectedKeys.map((key) => {
    const raw = pointsByMetric[key];
    return {
      key,
      label: METRICS[key].label,
      color: METRICS[key].colorVar,
      points: indexed ? indexToPercentChange(raw) : raw,
    };
  });

  const yAxisLabel = indexed ? "% change from first logged value" : selectedKeys.length > 0 ? METRICS[selectedKeys[0]].unit : "";

  return (
    <div className="data-dashboard">
      <h2>Data Dashboard</h2>

      <div className="data-dashboard__picker">
        {(Object.keys(METRICS) as MetricKey[]).map((key) => (
          <label key={key} className="data-dashboard__picker-item">
            <input type="checkbox" checked={selected.has(key)} onChange={() => toggleMetric(key)} />
            <span className="line-chart__legend-swatch" style={{ backgroundColor: METRICS[key].colorVar }} />
            {METRICS[key].label}
          </label>
        ))}
      </div>

      {loading ? (
        <p className="muted">Loading...</p>
      ) : selectedKeys.length === 0 ? (
        <p className="muted">Select one or more metrics above to see the trend.</p>
      ) : (
        <div className="dashboard-chart">
          {indexed && (
            <p className="muted">
              These metrics use different units, so they're shown indexed to each one's own starting value rather than on a
              shared raw scale.
            </p>
          )}
          <LineChart series={series} yAxisLabel={yAxisLabel} formatValue={(v) => (indexed ? `${v > 0 ? "+" : ""}${v}%` : String(v))} />
        </div>
      )}
    </div>
  );
}
