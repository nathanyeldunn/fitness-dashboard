import { useEffect, useState } from "react";
import { getOneRepMaxOverview, type OneRepMaxLift } from "../../lib/db/strengthData";
import type { CanonicalLift } from "../../lib/lifts";
import { LIFT_LABELS } from "../../lib/lifts";
import { BIG_4 } from "../../lib/strength";
import { subscribeHomeData } from "./dataBus";
import type { WidgetDefinition, WidgetRenderProps } from "./types";

const LIFT_COLOR: Record<CanonicalLift, string> = { squat: "var(--accent)", bench: "var(--chart-2)", deadlift: "var(--chart-3)", ohp: "var(--warning)" };

type Overview = Record<CanonicalLift, OneRepMaxLift>;

function Spark({ values, color, height }: { values: (number | null)[]; color: string; height: number }) {
  const pts = values.map((v, i) => ({ v, i })).filter((p): p is { v: number; i: number } => p.v !== null);
  if (pts.length < 2) return <div className="orm__spark-empty" style={{ height }} />;
  const min = Math.min(...pts.map((p) => p.v));
  const max = Math.max(...pts.map((p) => p.v));
  const span = max - min || 1;
  const w = 120;
  const pad = 3;
  const points = pts.map((p) => `${((p.i / (values.length - 1)) * (w - 4) + 2).toFixed(1)},${(height - pad - ((p.v - min) / span) * (height - pad * 2)).toFixed(1)}`).join(" ");
  return (
    <svg className="orm__spark" width="100%" height={height} viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none" aria-hidden="true">
      <polyline points={points} fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function Delta({ lift, small }: { lift: OneRepMaxLift; small?: boolean }) {
  if (lift.delta === null) return <span className="pw__label">{small ? "no change data" : ""}</span>;
  if (lift.delta === 0) return <span className="pw__label">same</span>;
  const up = lift.delta > 0;
  const text = `${up ? "+" : "−"}${Math.abs(lift.delta)}`;
  const basis = small ? (lift.deltaBasis === "test" ? " since test" : " in 4 weeks") : "";
  return (
    <span className={up ? "orm__up" : "orm__down"}>
      {text}
      {basis}
    </span>
  );
}

function monthDay(iso: string): string {
  return new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function OneRepMax({ size, page }: WidgetRenderProps) {
  const [data, setData] = useState<Overview | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = () => void getOneRepMaxOverview().then((d) => !cancelled && setData(d));
    load();
    const unsub = subscribeHomeData(load);
    return () => {
      cancelled = true;
      unsub();
    };
  }, []);

  if (!data) return null;
  if (BIG_4.every((l) => data[l].current === null)) {
    return (
      <div className="pw">
        <span className="pw__label">Estimated 1RMs</span>
        <span className="pw__none cw__empty">No lift data yet. Log or test your squat, bench, deadlift or OHP.</span>
      </div>
    );
  }

  if (size === "small") {
    const lift = (page && (BIG_4 as readonly string[]).includes(page) ? page : "squat") as CanonicalLift;
    const d = data[lift];
    return (
      <div className="pw">
        <span className="pw__label" style={{ color: LIFT_COLOR[lift] }}>
          {LIFT_LABELS[lift]} 1RM
        </span>
        <div className="ww__total">
          {d.current ?? "—"}
          <span className="pw__label"> lb</span>
        </div>
        <Delta lift={d} small />
        <div className="ww__spacer" />
        <Spark values={d.series} color={LIFT_COLOR[lift]} height={30} />
      </div>
    );
  }

  if (size === "medium") {
    return (
      <div className="pw">
        <span className="pw__label">Estimated 1RMs</span>
        <div className="orm__grid">
          {BIG_4.map((l) => (
            <div key={l} className="orm__cell">
              <div className="pw__label">{LIFT_LABELS[l]}</div>
              <div className="orm__row">
                <b>{data[l].current ?? "—"}</b>
                <Delta lift={data[l]} />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const tests = BIG_4.map((l) => data[l].lastTest?.date).filter((d): d is string => !!d);
  const lastTest = tests.sort().pop();
  return (
    <div className="pw">
      <div className="fw__head">
        <span className="pw__label">Estimated 1RMs</span>
        <span className="pw__label">Epley{lastTest ? ` · last test ${monthDay(lastTest)}` : ""}</span>
      </div>
      <div className="orm__grid orm__grid--large">
        {BIG_4.map((l) => (
          <div key={l} className="orm__cell">
            <div className="fw__head">
              <span className="pw__label">{LIFT_LABELS[l]}</span>
              <Delta lift={data[l]} />
            </div>
            <div className="orm__big">{data[l].current ?? "—"}</div>
            <Spark values={data[l].series} color={LIFT_COLOR[l]} height={34} />
          </div>
        ))}
      </div>
    </div>
  );
}

export const oneRepMaxWidget: WidgetDefinition = {
  id: "one-rep-max",
  title: "1RMs",
  description: "Estimated 1RM for squat, bench, deadlift and OHP, with change since your last test. Small swipes through each lift.",
  sizes: ["small", "medium", "large"],
  defaultSize: "small",
  pages: BIG_4.map((l) => ({ id: l, label: LIFT_LABELS[l] })),
  pagedSizes: ["small"],
  defaultPaged: true,
  category: "Strength",
  route: "expand-one-rep-max",
  render: (props) => <OneRepMax {...props} />,
};
