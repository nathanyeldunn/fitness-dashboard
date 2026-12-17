import { useEffect, useState } from "react";
import { todayISO } from "../../lib/dateUtils";
import { getAllBodyWeightEntries } from "../../lib/db/bodyWeight";
import { getAllFoodLogEntries } from "../../lib/db/nutrition";
import {
  computeRollingAverageSeries,
  groupCaloriesByDay,
  groupProteinByDay,
  indexToPercentChange,
  lastDays,
  type SeriesPoint,
} from "../../lib/trendSeries";
import { subscribeHomeData } from "./dataBus";
import { parseMulti, type WidgetDefinition, type WidgetRenderProps } from "./types";

type MetricKey = "bodyweight" | "bodyweightAvg" | "protein" | "calories";

interface MetricDef {
  label: string;
  short: string;
  unit: string;
  color: string;
  decimals: number;
}

const METRICS: Record<MetricKey, MetricDef> = {
  bodyweight: { label: "Bodyweight", short: "Weight", unit: "lbs", color: "var(--series-bodyweight)", decimals: 1 },
  bodyweightAvg: { label: "7-day avg weight", short: "Weight", unit: "lbs", color: "var(--accent)", decimals: 1 },
  protein: { label: "Protein", short: "Protein", unit: "g", color: "var(--chart-3)", decimals: 0 },
  calories: { label: "Calories", short: "Calories", unit: "kcal", color: "var(--warning)", decimals: 0 },
};
const METRIC_KEYS = Object.keys(METRICS) as MetricKey[];

type AllSeries = Record<MetricKey, SeriesPoint[]>;

const W = 280;

async function load(): Promise<AllSeries> {
  const [weights, foods] = await Promise.all([getAllBodyWeightEntries(), getAllFoodLogEntries()]);
  return {
    bodyweight: weights.map((e) => ({ date: e.loggedDate, value: e.weightLbs })).sort((a, b) => a.date.localeCompare(b.date)),
    bodyweightAvg: computeRollingAverageSeries(weights),
    protein: groupProteinByDay(foods),
    calories: groupCaloriesByDay(foods),
  };
}

function daysFor(range: string, size: string): number {
  if (range === "30" || range === "90") return Number(range);
  return size === "large" ? 90 : 30;
}

interface Line {
  key: MetricKey;
  points: SeriesPoint[];
}

function Chart({ lines, height, grid, strokeWidth }: { lines: Line[]; height: number; grid: boolean; strokeWidth: number }) {
  const all = lines.flatMap((l) => l.points);
  if (all.length < 2) return <div className="to__none">Not enough data in this range yet.</div>;
  const pad = 4;
  const vals = all.map((p) => p.value);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || 1;
  const times = all.map((p) => new Date(p.date).getTime());
  const t0 = Math.min(...times);
  const tSpan = Math.max(...times) - t0 || 1;
  const x = (d: string) => pad + ((new Date(d).getTime() - t0) / tSpan) * (W - pad * 2);
  const y = (v: number) => pad + (1 - (v - min) / span) * (height - pad * 2);
  return (
    <svg className="to__chart" viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" style={{ height }} aria-hidden="true">
      {grid &&
        [0.25, 0.5, 0.75].map((f) => (
          <line key={f} x1="0" x2={W} y1={height * f} y2={height * f} stroke="var(--border-hairline)" vectorEffect="non-scaling-stroke" />
        ))}
      {lines.map((l) => (
        <polyline
          key={l.key}
          points={l.points.map((p) => `${x(p.date).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ")}
          fill="none"
          stroke={METRICS[l.key].color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      ))}
    </svg>
  );
}

function Legend({ keys }: { keys: MetricKey[] }) {
  return (
    <div className="to__legend">
      {keys.map((k) => (
        <span key={k} className="pw__label">
          <span style={{ color: METRICS[k].color }}>&#9679;</span> {METRICS[k].label}
        </span>
      ))}
    </div>
  );
}

function TrendOverlay({ size, settings }: WidgetRenderProps) {
  const [data, setData] = useState<AllSeries | null>(null);

  useEffect(() => {
    let cancelled = false;
    const run = () => void load().then((d) => !cancelled && setData(d));
    run();
    const unsub = subscribeHomeData(run);
    return () => {
      cancelled = true;
      unsub();
    };
  }, []);

  if (!data) return null;
  const chosen = parseMulti(settings.metrics, "bodyweightAvg,protein").filter((k): k is MetricKey => k in METRICS);
  const keys = chosen.length > 0 ? chosen : (["bodyweightAvg"] as MetricKey[]);
  const days = daysFor(String(settings.range ?? "auto"), size);
  const today = todayISO();
  const windowed = (k: MetricKey) => lastDays(data[k], today, days);

  if (size === "small") {
    const k = keys[0];
    const def = METRICS[k];
    const pts = windowed(k);
    if (pts.length < 2) {
      return (
        <div className="pw">
          <span className="pw__label">{def.short} trend</span>
          <span className="pw__none cw__empty">Not enough data in the last {days} days.</span>
        </div>
      );
    }
    const last = pts[pts.length - 1].value;
    const delta = Math.round((last - pts[0].value) * 10 ** def.decimals) / 10 ** def.decimals;
    return (
      <div className="pw to__small">
        <span className="pw__label">{def.short} trend</span>
        <Chart lines={[{ key: k, points: pts }]} height={50} grid={false} strokeWidth={3} />
        <div>
          <span className="to__value">{last.toFixed(def.decimals)}</span>{" "}
          {delta === 0 ? (
            <span className="pw__label">no change</span>
          ) : (
            <span className="to__delta">
              {delta < 0 ? "down" : "up"} {Math.abs(delta).toFixed(def.decimals)}
            </span>
          )}
        </div>
      </div>
    );
  }

  const indexed = new Set(keys.map((k) => METRICS[k].unit)).size > 1;
  const lines: Line[] = keys.map((k) => ({ key: k, points: indexed ? indexToPercentChange(windowed(k)) : windowed(k) }));
  const title =
    size === "medium" && keys.length === 2
      ? `${METRICS[keys[0]].short} vs. ${METRICS[keys[1]].short.toLowerCase()} · ${days} days`
      : `Compare metrics · ${days} days`;

  return (
    <div className="pw to__wrap">
      <span className="pw__label">{title}</span>
      <Chart lines={lines} height={size === "large" ? 140 : 62} grid={size === "large"} strokeWidth={size === "large" ? 3 : 2.5} />
      <Legend keys={keys} />
      {indexed && size === "large" && <span className="pw__label">Different units, shown as % change from the start.</span>}
    </div>
  );
}

export const trendOverlayWidget: WidgetDefinition = {
  id: "trend-overlay",
  title: "Trend overlay",
  description: "Bodyweight, protein and calorie trends. Small shows one metric; Medium and Large overlay the ones you choose.",
  sizes: ["small", "medium", "large"],
  defaultSize: "small",
  settings: [
    {
      key: "metrics",
      label: "Metrics (Small uses the first)",
      multi: true,
      default: "bodyweightAvg,protein",
      options: METRIC_KEYS.map((k) => ({ value: k, label: METRICS[k].label })),
    },
    {
      key: "range",
      label: "Range",
      default: "auto",
      options: [
        { value: "auto", label: "Automatic (30 days, 90 on Large)" },
        { value: "30", label: "30 days" },
        { value: "90", label: "90 days" },
      ],
    },
  ],
  category: "Trends",
  route: "expand-trends",
  render: (props) => <TrendOverlay {...props} />,
};
