import { useCallback, useEffect, useState } from "react";
import { todayISO } from "../../lib/dateUtils";
import { getAllBodyWeightEntries, logBodyWeight } from "../../lib/db/bodyWeight";
import { buildTrend, spanChange, trailingAverage, weeklyChange, type TrendPoint, type WeightPoint } from "../../lib/bodyweightTrend";
import { emitHomeDataChanged, subscribeHomeData } from "./dataBus";
import type { WidgetDefinition, WidgetRenderProps } from "./types";

const BLUE = "var(--accent)";
const GRAY = "var(--text-muted)";

function Sparkline({ trend, height, rawOpacity = 1, rawWidth = 2.5, avgWidth = 1.5, avgDashed = true }: {
  trend: TrendPoint[];
  height: number;
  rawOpacity?: number;
  rawWidth?: number;
  avgWidth?: number;
  avgDashed?: boolean;
}) {
  if (trend.length < 2) return <div className="bw__nochart">Log a few weigh-ins to see a trend</div>;
  const W = 280;
  const pad = 4;
  const vals = trend.flatMap((p) => [p.raw, p.avg]);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || 1;
  const t0 = new Date(trend[0].date).getTime();
  const t1 = new Date(trend[trend.length - 1].date).getTime();
  const tSpan = t1 - t0 || 1;
  const x = (d: string) => pad + ((new Date(d).getTime() - t0) / tSpan) * (W - pad * 2);
  const y = (v: number) => pad + (1 - (v - min) / span) * (height - pad * 2);
  const pts = (k: "raw" | "avg") => trend.map((p) => `${x(p.date).toFixed(1)},${y(p[k]).toFixed(1)}`).join(" ");
  return (
    <svg className="bw__chart" viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" style={{ height }}>
      <polyline points={pts("raw")} fill="none" stroke={BLUE} strokeWidth={rawWidth} strokeOpacity={rawOpacity} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      <polyline points={pts("avg")} fill="none" stroke={avgDashed ? GRAY : BLUE} strokeWidth={avgWidth} strokeDasharray={avgDashed ? "3 3" : undefined} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function Change({ value, suffix }: { value: number | null; suffix: string }) {
  if (value == null) return <span className="pw__label">{suffix === "this week" ? "Not enough data yet" : ""}</span>;
  if (value === 0) return <span className="pw__label">no change {suffix}</span>;
  const down = value < 0;
  return (
    <span className={down ? "bw__change bw__change--down" : "bw__change"}>
      {down ? "down" : "up"} {Math.abs(value)} {suffix}
    </span>
  );
}

function Bodyweight({ size }: WidgetRenderProps) {
  const [entries, setEntries] = useState<WeightPoint[] | null>(null);
  const [input, setInput] = useState("");
  const today = todayISO();

  const load = useCallback(async () => {
    const all = await getAllBodyWeightEntries();
    setEntries(all.map((e) => ({ date: e.loggedDate, lbs: e.weightLbs })));
  }, []);

  useEffect(() => {
    void load();
    return subscribeHomeData(() => void load());
  }, [load]);

  if (!entries) return null;
  const latest = entries.length > 0 ? entries.reduce((a, b) => (a.date >= b.date ? a : b)) : null;
  const asOf = latest ? (latest.date > today ? latest.date : today) : today;
  const avg = trailingAverage(entries, asOf, 7);
  const change = weeklyChange(entries, asOf);
  const big = (
    <div className="ww__total">
      {latest ? latest.lbs : "—"}
      <span className="pw__label"> lb</span>
    </div>
  );
  const avgLine = <span className="pw__label">{avg != null ? `7-day avg ${avg}` : "No weigh-ins yet"}</span>;

  if (size === "small") {
    return (
      <div className="pw">
        <span className="pw__label">Bodyweight</span>
        {big}
        {avgLine}
        <div className="ww__spacer" />
        <Change value={change} suffix="this week" />
      </div>
    );
  }

  if (size === "medium") {
    const trend = buildTrend(entries, asOf, 14);
    return (
      <div className="pw">
        <div className="fw__head">
          <span className="pw__label">Bodyweight</span>
          <Change value={change} suffix="this week" />
        </div>
        <div className="bw__mid">
          <div>
            {big}
            {avgLine}
          </div>
          <div className="bw__spark">
            <Sparkline trend={trend} height={56} rawOpacity={0.45} rawWidth={2} avgWidth={3} avgDashed={false} />
          </div>
        </div>
      </div>
    );
  }

  const trend = buildTrend(entries, asOf, 30);
  const span = spanChange(trend);
  const value = parseFloat(input);
  const canLog = Number.isFinite(value) && value > 0;

  async function logIt() {
    if (!canLog) return;
    await logBodyWeight(today, value);
    setInput("");
    emitHomeDataChanged();
  }

  return (
    <div className="pw">
      <div className="fw__head">
        <span className="pw__label">Bodyweight · 30 days</span>
        <Change value={span} suffix="lb" />
      </div>
      {big}
      {avgLine}
      <div className="bw__big-chart">
        <Sparkline trend={trend} height={110} rawOpacity={0.45} rawWidth={2} avgWidth={3} avgDashed={false} />
      </div>
      <div className="bw__log">
        <input
          type="number"
          inputMode="decimal"
          min="0"
          step="0.1"
          className="bw__input"
          placeholder={latest ? String(latest.lbs) : "lb"}
          aria-label="Weight in pounds"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void logIt()}
        />
        <button type="button" className="tw__start bw__go" disabled={!canLog} onClick={() => void logIt()}>
          Log weigh-in
        </button>
      </div>
    </div>
  );
}

export const bodyweightWidget: WidgetDefinition = {
  id: "bodyweight",
  title: "Bodyweight",
  description: "Latest weight, 7-day average and weekly change; larger sizes add a trend chart and weigh-in entry.",
  sizes: ["small", "medium", "large"],
  defaultSize: "small",
  category: "Body",
  route: "expand-bodyweight",
  render: (props) => <Bodyweight {...props} />,
};
