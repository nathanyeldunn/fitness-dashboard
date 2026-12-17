import { addDaysISO } from "../lib/dateUtils";

interface Point {
  date: string;
  value: number;
}

const W = 320;
const H = 116;
const LEFT = 24;
const BOTTOM = 14;
const label = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
const time = (date: string) => new Date(`${date}T00:00:00Z`).getTime();

/** A filled line over the `days` ending on `end`, with an optional dotted line of daily values. */
export function TrendChart({ end, days, line, daily, every, dots }: { end: string; days: number; line: Point[]; daily?: Point[]; every: number; dots?: boolean }) {
  const all = [...line, ...(daily ?? [])].map((p) => p.value);
  const low = Math.floor(Math.min(...all)) - 1;
  // A span that divides by three keeps the gridlines on evenly spaced whole pounds.
  const high = low + Math.ceil((Math.ceil(Math.max(...all)) + 1 - low) / 3) * 3;
  const start = addDaysISO(end, 1 - days);
  const x = (date: string) => LEFT + 6 + ((time(date) - time(start)) / (time(end) - time(start))) * (W - LEFT - 24);
  const y = (v: number) => 4 + (1 - (v - low) / (high - low)) * (H - BOTTOM - 8);
  const path = (points: Point[]) => points.map((p, i) => `${i ? "L" : "M"}${x(p.date).toFixed(1)} ${y(p.value).toFixed(1)}`).join("");
  const floor = H - BOTTOM;
  return (
    <svg className="bd-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Bodyweight trend">
      {[0, 1, 2, 3].map((i) => {
        const v = low + ((high - low) * i) / 3;
        return (
          <g key={i}>
            <line x1={LEFT} x2={W} y1={y(v)} y2={y(v)} className="bd-chart__grid" />
            <text x={0} y={y(v) + 3}>
              {Math.round(v)}
            </text>
          </g>
        );
      })}
      {Array.from({ length: Math.floor((days - 1) / every) + 1 }, (_, i) => addDaysISO(end, -i * every)).map((d) => (
        <text key={d} x={x(d)} y={H - 2} textAnchor="middle">
          {label(d)}
        </text>
      ))}
      <path d={`${path(line)}L${x(line[line.length - 1].date)} ${floor}L${x(line[0].date)} ${floor}Z`} className="bd-chart__area" />
      <path d={path(line)} className="bd-chart__line" />
      {daily && <path d={path(daily)} className="bd-chart__daily" />}
      {dots && line.map((p) => <circle key={p.date} cx={x(p.date)} cy={y(p.value)} r={2.5} />)}
    </svg>
  );
}
