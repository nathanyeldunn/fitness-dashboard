import { useEffect, useState } from "react";
import { getMuscleSnapshot, type MuscleSnapshot } from "../../lib/db/muscleData";
import { ALL_SUBS, GROUP_ORDER, MUSCLE_GROUPS, SUB_LABELS, standing, type Standing, type Subgroup } from "../../lib/muscles";
import { BACK, FILL, FRONT, Silhouette, fmt, type Shape } from "../muscleMapShapes";
import { subscribeHomeData } from "./dataBus";
import type { WidgetDefinition, WidgetRenderProps } from "./types";

const BODY = "var(--surface-raised)";
const BODY_LINE = "var(--border-hairline)";
const NO_DATA_LINE = "var(--text-muted)";

function Figure({ side, snap, width, height }: { side: "front" | "back"; snap: MuscleSnapshot; width: number; height: number }) {
  const shapes: Shape[] = side === "front" ? FRONT : BACK;
  const mirror = "translate(120 0) scale(-1 1)";
  return (
    <svg width={width} height={height} viewBox="14 8 92 210" role="img" aria-label={`${side} body map`}>
      <Silhouette ox={0} fill={BODY} stroke={BODY_LINE} />
      {shapes.flatMap((sh) => {
        const st = standing(snap.sub[sh.sub]?.pct ?? null, snap.average);
        const props = {
          d: sh.d,
          fill: st === "none" ? "var(--surface)" : FILL[st],
          fillOpacity: snap.sub[sh.sub]?.provisional ? 0.5 : 1,
          stroke: st === "none" ? NO_DATA_LINE : undefined,
          strokeWidth: st === "none" ? 1 : undefined,
          strokeDasharray: st === "none" ? "3 2" : undefined,
        };
        const left = <path key={sh.sub} {...props} />;
        return sh.mirror ? [left, <path key={`${sh.sub}m`} {...props} transform={mirror} />] : [left];
      })}
    </svg>
  );
}

function BodyMap({ size }: WidgetRenderProps) {
  const [snap, setSnap] = useState<MuscleSnapshot | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = () => void getMuscleSnapshot().then((s) => !cancelled && setSnap(s));
    load();
    const unsub = subscribeHomeData(load);
    return () => {
      cancelled = true;
      unsub();
    };
  }, []);

  if (!snap) return null;
  const withData = ALL_SUBS.filter((s) => snap.sub[s] !== null);
  if (withData.length === 0) {
    return (
      <div className="pw">
        <span className="pw__label">Body map</span>
        <span className="pw__none cw__empty">No muscle data yet. Tag your exercises by muscle and log each lift at least twice, two weeks apart.</span>
      </div>
    );
  }

  const std = (s: Subgroup): Standing => standing(snap.sub[s]?.pct ?? null, snap.average);
  const counts = { ahead: 0, even: 0, lagging: 0 };
  for (const s of withData) {
    const st = std(s);
    if (st !== "none") counts[st]++;
  }
  const lowest = [...withData].sort((a, b) => (snap.sub[a]?.pct ?? 0) - (snap.sub[b]?.pct ?? 0))[0];
  const lowestStanding = std(lowest);

  if (size === "small") {
    const side = FRONT.some((sh) => sh.sub === lowest) ? "front" : "back";
    return (
      <div className="pw">
        <span className="pw__label">Body map</span>
        <div className="bm__small">
          <div>
            <div className="bm__name">{lowestStanding === "lagging" ? SUB_LABELS[lowest] : "On pace"}</div>
            <div className="pw__label">
              <i className="bm__dot" style={{ background: lowestStanding === "lagging" ? FILL.lagging : FILL.even }} />
              {lowestStanding === "lagging" ? "lagging" : "nothing lagging"}
            </div>
          </div>
          <Figure side={side} snap={snap} width={48} height={88} />
        </div>
      </div>
    );
  }

  const legend = (
    <div className="bm__legend">
      <div>
        <i className="bm__dot" style={{ background: FILL.ahead }} />
        Ahead{size === "medium" ? `: ${counts.ahead}` : ""}
      </div>
      <div>
        <i className="bm__dot" style={{ background: FILL.even }} />
        Even{size === "medium" ? `: ${counts.even}` : ""}
      </div>
      <div>
        <i className="bm__dot" style={{ background: FILL.lagging }} />
        Lagging{size === "medium" ? `: ${counts.lagging}` : ""}
      </div>
      {size === "large" && (
        <div>
          <i className="bm__dot bm__dot--none" />
          No data
        </div>
      )}
    </div>
  );

  if (size === "medium") {
    return (
      <div className="pw">
        <div className="bm__medium">
          <div className="bm__figs">
            <Figure side="front" snap={snap} width={62} height={116} />
            <Figure side="back" snap={snap} width={62} height={116} />
          </div>
          <div className="bm__side">
            <div className="pw__label bm__sub">12-week e1RM progress</div>
            {legend}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="pw">
      <div className="fw__head">
        <span className="pw__label">Muscle progress · 12 weeks</span>
        <span className="pw__label">avg {fmt(snap.average)}</span>
      </div>
      <div className="bm__large">
        <Figure side="front" snap={snap} width={84} height={152} />
        <Figure side="back" snap={snap} width={84} height={152} />
        {legend}
      </div>
      <div className="bm__chips">
        {GROUP_ORDER.map((g) => {
          const v = snap.groups[g];
          return (
            <div key={g} className="bm__chip">
              {MUSCLE_GROUPS[g].label}
              <br />
              <span style={{ color: v === null ? "var(--text-muted)" : FILL[standing(v, snap.average)] }}>{fmt(v)}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export const bodyMapWidget: WidgetDefinition = {
  id: "body-map",
  title: "Body map",
  description: "Front and back body map shaded by 12-week e1RM progress per muscle. Small names your most lagging muscle.",
  sizes: ["small", "medium", "large"],
  defaultSize: "medium",
  category: "Body",
  route: "expand-body-map",
  render: (props) => <BodyMap {...props} />,
};
