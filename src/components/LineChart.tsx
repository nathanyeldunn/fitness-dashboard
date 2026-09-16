import { useRef, useState } from "react";

export interface ChartPoint {
  date: string;
  value: number;
}

export interface ChartSeries {
  key: string;
  label: string;
  /** A CSS color, typically a `var(--series-*)` custom property so light/dark swap in one place. */
  color: string;
  points: ChartPoint[];
}

interface Props {
  series: ChartSeries[];
  /** e.g. "lbs" or "% change from first logged value" — shown on the y-axis and in the tooltip. */
  yAxisLabel: string;
  formatValue?: (v: number) => string;
}

const WIDTH = 640;
const HEIGHT = 320;
const PADDING = { top: 16, right: 44, bottom: 32, left: 52 };
const INNER_WIDTH = WIDTH - PADDING.left - PADDING.right;
const INNER_HEIGHT = HEIGHT - PADDING.top - PADDING.bottom;

function niceTicks(min: number, max: number, count = 4): number[] {
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const range = max - min;
  const rawStep = range / count;
  const mag = 10 ** Math.floor(Math.log10(rawStep));
  const norm = rawStep / mag;
  const step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
  const niceMin = Math.floor(min / step) * step;
  const niceMax = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = niceMin; v <= niceMax + step * 0.5; v += step) {
    ticks.push(Math.round(v * 1000) / 1000);
  }
  return ticks;
}

function dateToTime(dateISO: string): number {
  return new Date(`${dateISO}T00:00:00Z`).getTime();
}

export function LineChart({ series, yAxisLabel, formatValue = (v) => String(Math.round(v * 10) / 10) }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [hoverDate, setHoverDate] = useState<string | null>(null);
  const [showTable, setShowTable] = useState(false);

  const allDates = Array.from(new Set(series.flatMap((s) => s.points.map((p) => p.date)))).sort();
  const hasData = allDates.length > 0;

  const allValues = series.flatMap((s) => s.points.map((p) => p.value));
  const rawMin = hasData ? Math.min(...allValues) : 0;
  const rawMax = hasData ? Math.max(...allValues) : 1;
  const ticks = niceTicks(rawMin, rawMax);
  const yDomain: [number, number] = [ticks[0], ticks[ticks.length - 1]];

  const xMin = hasData ? dateToTime(allDates[0]) : 0;
  const xMax = hasData ? dateToTime(allDates[allDates.length - 1]) : 1;

  function xScale(dateISO: string): number {
    if (xMax === xMin) return PADDING.left + INNER_WIDTH / 2;
    return PADDING.left + ((dateToTime(dateISO) - xMin) / (xMax - xMin)) * INNER_WIDTH;
  }

  function yScale(value: number): number {
    const [lo, hi] = yDomain;
    if (hi === lo) return PADDING.top + INNER_HEIGHT / 2;
    return PADDING.top + INNER_HEIGHT - ((value - lo) / (hi - lo)) * INNER_HEIGHT;
  }

  function handlePointerMove(e: React.PointerEvent<SVGRectElement>) {
    if (!hasData || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * WIDTH;
    let nearest = allDates[0];
    let nearestDist = Infinity;
    for (const d of allDates) {
      const dist = Math.abs(xScale(d) - px);
      if (dist < nearestDist) {
        nearestDist = dist;
        nearest = d;
      }
    }
    setHoverDate(nearest);
  }

  const showLegend = series.length >= 2;

  return (
    <div className="line-chart">
      <svg ref={svgRef} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="line-chart__svg" role="img">
        {ticks.map((t) => (
          <g key={t}>
            <line
              x1={PADDING.left}
              x2={WIDTH - PADDING.right}
              y1={yScale(t)}
              y2={yScale(t)}
              className="line-chart__gridline"
            />
            <text x={PADDING.left - 8} y={yScale(t)} className="line-chart__tick" textAnchor="end" dominantBaseline="middle">
              {formatValue(t)}
            </text>
          </g>
        ))}

        {hasData && (
          <>
            <text x={PADDING.left} y={12} className="line-chart__axis-label">
              {yAxisLabel}
            </text>
            <text
              x={PADDING.left}
              y={HEIGHT - 6}
              className="line-chart__tick"
            >
              {allDates[0]}
            </text>
            <text x={WIDTH - PADDING.right} y={HEIGHT - 6} className="line-chart__tick" textAnchor="end">
              {allDates[allDates.length - 1]}
            </text>
          </>
        )}

        {series.map((s) => {
          const pts = [...s.points].sort((a, b) => a.date.localeCompare(b.date));
          if (pts.length === 0) return null;
          const d = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${xScale(p.date)} ${yScale(p.value)}`).join(" ");
          const last = pts[pts.length - 1];
          return (
            <g key={s.key}>
              <path d={d} fill="none" stroke={s.color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
              {pts.map((p) => (
                <circle key={p.date} cx={xScale(p.date)} cy={yScale(p.value)} r={3} fill={s.color} />
              ))}
              <circle cx={xScale(last.date)} cy={yScale(last.value)} r={6} fill="var(--bg)" />
              <circle cx={xScale(last.date)} cy={yScale(last.value)} r={4} fill={s.color} />
              {series.length === 1 && (
                <text x={xScale(last.date) + 8} y={yScale(last.value)} className="line-chart__end-label" dominantBaseline="middle">
                  {formatValue(last.value)}
                </text>
              )}
            </g>
          );
        })}

        {hoverDate && (
          <line
            x1={xScale(hoverDate)}
            x2={xScale(hoverDate)}
            y1={PADDING.top}
            y2={HEIGHT - PADDING.bottom}
            className="line-chart__crosshair"
          />
        )}

        <rect
          x={PADDING.left}
          y={PADDING.top}
          width={INNER_WIDTH}
          height={INNER_HEIGHT}
          fill="transparent"
          onPointerMove={handlePointerMove}
          onPointerLeave={() => setHoverDate(null)}
        />
      </svg>

      {hoverDate && (
        <div className="line-chart__tooltip">
          <div className="line-chart__tooltip-date">{hoverDate}</div>
          {series.map((s) => {
            const point = s.points.find((p) => p.date === hoverDate);
            return (
              <div key={s.key} className="line-chart__tooltip-row">
                <span className="line-chart__tooltip-key" style={{ backgroundColor: s.color }} />
                <span className="line-chart__tooltip-value">{point ? formatValue(point.value) : "—"}</span>
                <span className="muted">{s.label}</span>
              </div>
            );
          })}
        </div>
      )}

      {showLegend && (
        <div className="line-chart__legend">
          {series.map((s) => (
            <span key={s.key} className="line-chart__legend-item">
              <span className="line-chart__legend-swatch" style={{ backgroundColor: s.color }} />
              {s.label}
            </span>
          ))}
        </div>
      )}

      {!hasData && <p className="muted">No data logged yet for the selected metric(s).</p>}

      {hasData && (
        <>
          <button type="button" className="link-button" onClick={() => setShowTable((v) => !v)}>
            {showTable ? "Hide table" : "View as table"}
          </button>
          {showTable && (
            <div className="line-chart__table-wrap">
              <table className="line-chart__table">
                <thead>
                  <tr>
                    <th>Date</th>
                    {series.map((s) => (
                      <th key={s.key}>{s.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {allDates.map((d) => (
                    <tr key={d}>
                      <td>{d}</td>
                      {series.map((s) => {
                        const point = s.points.find((p) => p.date === d);
                        return <td key={s.key}>{point ? formatValue(point.value) : "—"}</td>;
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
