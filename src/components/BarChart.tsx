export interface BarPoint {
  label: string;
  value: number;
}

interface Props {
  points: BarPoint[];
  /** Shown as the first/last x-axis tick, e.g. a date range. */
  startLabel?: string;
  endLabel?: string;
}

const WIDTH = 640;
const HEIGHT = 210;
const PADDING = { top: 10, right: 8, bottom: 26, left: 8 };
const INNER_WIDTH = WIDTH - PADDING.left - PADDING.right;
const INNER_HEIGHT = HEIGHT - PADDING.top - PADDING.bottom;

/** Dark-canvas bar chart matching the line chart's gridline/label treatment (REDESIGN-strong.md §3 "Charts") — used for the workouts-per-week metric on Trends. */
export function BarChart({ points, startLabel, endLabel }: Props) {
  const max = Math.max(1, ...points.map((p) => p.value));
  const barGap = 10;
  const barWidth = points.length > 0 ? Math.min(40, (INNER_WIDTH - barGap * (points.length - 1)) / points.length) : 0;
  const rowWidth = barWidth + barGap;
  const groupWidth = points.length * rowWidth - barGap;
  const startX = PADDING.left + (INNER_WIDTH - groupWidth) / 2;

  function barHeight(value: number): number {
    return max === 0 ? 0 : (value / max) * (INNER_HEIGHT - 8);
  }

  return (
    <div className="bar-chart">
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="bar-chart__svg" role="img">
        <line
          x1={PADDING.left}
          x2={WIDTH - PADDING.right}
          y1={PADDING.top + INNER_HEIGHT}
          y2={PADDING.top + INNER_HEIGHT}
          className="bar-chart__baseline"
        />
        {points.map((p, i) => {
          const h = barHeight(p.value);
          const x = startX + i * rowWidth;
          const y = PADDING.top + INNER_HEIGHT - h;
          return (
            <g key={i}>
              <rect x={x} y={y} width={barWidth} height={Math.max(h, 2)} rx={5} className="bar-chart__bar" />
              <text x={x + barWidth / 2} y={y - 6} className="bar-chart__value" textAnchor="middle">
                {p.value}
              </text>
            </g>
          );
        })}
        {startLabel && (
          <text x={PADDING.left} y={HEIGHT - 6} className="bar-chart__tick">
            {startLabel}
          </text>
        )}
        {endLabel && (
          <text x={WIDTH - PADDING.right} y={HEIGHT - 6} className="bar-chart__tick" textAnchor="end">
            {endLabel}
          </text>
        )}
      </svg>
      {points.length === 0 && <p className="muted">No completed training days logged yet.</p>}
    </div>
  );
}
