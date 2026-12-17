import { useState } from "react";
import { IconCheck, IconChevronLeft } from "../components/icons";
import { Barbell } from "../components/Barbell";
import { ProgressRing } from "../components/home/ProgressRing";
import { BACK, FILL, FRONT, Silhouette, type Shape } from "../components/muscleMapShapes";
import { useClubCelebration } from "../components/useClubCelebration";
import { todayISO } from "../lib/dateUtils";
import { LIFT_LABELS } from "../lib/lifts";
import { getShowChange } from "../lib/changePrefs";
import { standing, SUB_LABELS, type Subgroup } from "../lib/muscles";
import { BIG_3, BIG_4, CLUB_BASE, dotsScore, milestoneProgress, nextMilestone, weakestRelativeLift } from "../lib/strength";
import { gaugeLabel, gaugeScore, trainedLevel, type TrainedLevel } from "../lib/strengthGauge";
import { useDbData } from "../timeline/useDbData";
import { loadStrength, type StrengthScreenData } from "./strengthScreenData";
import "./strength.css";

const LIFT_COLOR = { squat: "var(--accent)", bench: "var(--chart-2)", deadlift: "var(--chart-3)" } as Record<string, string>;

export type StrengthDetail = "one-rep-max" | "club" | "strength-score" | "body-map" | "streak";

interface Props {
  onOpenScreen: (id: StrengthDetail) => void;
}

export function StrengthScreen({ onOpenScreen }: Props) {
  const today = todayISO();
  const [month, setMonth] = useState(today.slice(0, 7));
  const past = month !== today.slice(0, 7);
  const asOf = past ? monthEnd(month) : today;
  const data = useDbData(asOf, () => loadStrength(asOf));
  return (
    <div className="strength">
      <div className="st-head">
        <div>
          <p className="tl-eyebrow st-eyebrow">Strength</p>
          {past && <h1 className="st-title">{monthName(month)}</h1>}
        </div>
        <div className="st-pair">
          {past && (
            <button type="button" className="link-button" onClick={() => setMonth(today.slice(0, 7))}>
              Back to today
            </button>
          )}
          <History months={(data?.months ?? []).filter((m) => m < today.slice(0, 7))} value={month} onChange={setMonth} />
        </div>
      </div>
      {data && data.asOf === asOf && <Body data={data} past={past} onOpenScreen={onOpenScreen} />}
    </div>
  );
}

/** Completed months, in the app's own menu. */
function History({ months, value, onChange }: { months: string[]; value: string; onChange: (m: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="st-month" onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
      <button type="button" className="st-month__button" aria-haspopup="true" aria-expanded={open} onClick={() => setOpen(!open)}>
        History
        <IconChevronLeft width={16} height={16} />
      </button>
      {open && (
        <>
          <div className="st-month__backdrop" onClick={() => setOpen(false)} />
          <div className="st-month__menu">
            {months.length === 0 && <p className="muted">No completed months yet.</p>}
            {months.map((m) => (
              <button
                key={m}
                type="button"
                aria-current={m === value}
                onClick={() => {
                  onChange(m);
                  setOpen(false);
                }}
              >
                {monthName(m)}
                {m === value && <IconCheck width={14} height={14} />}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

const monthName = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString(undefined, { month: "long", year: "numeric", timeZone: "UTC" });
const shortMonth = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, { month: "short", timeZone: "UTC" });
/** Last day of a "YYYY-MM" month. */
const monthEnd = (m: string) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)), 0)).toISOString().slice(0, 10);

function CardHead({ title, sub, onDetails }: { title: string; sub: string; onDetails?: () => void }) {
  return (
    <div className="st-head">
      <div>
        <h2>{title}</h2>
        <span className="muted">{sub}</span>
      </div>
      {onDetails && (
        <button type="button" className="link-button" onClick={onDetails}>
          Details
        </button>
      )}
    </div>
  );
}

/**
 * The change from `from` to `to`. A past month always shows pounds and percent;
 * the current page (marked by `since`) follows the two switches in Settings.
 */
function Since({ from, to, unit = "lb", since }: { from: number | null; to: number | null; unit?: "lb" | "pts"; since?: string }) {
  if (from === null || to === null || from <= 0) return null;
  const current = since !== undefined;
  const showLb = !current || getShowChange("lb");
  const showPercent = !current || getShowChange("percent");
  // Score points are not pounds or a percent, so they go only when both are off.
  if (!showLb && !showPercent) return null;
  const diff = to - from;
  const sign = diff > 0 ? "+" : diff < 0 ? "−" : "";
  const amount = `${sign}${Math.abs(diff)} ${unit}`;
  const percent = `${sign}${Math.abs((diff / from) * 100).toFixed(1)}%`;
  const text = unit === "pts" ? amount : showLb && showPercent ? `${amount} (${percent})` : showLb ? amount : percent;
  return (
    <small className={diff > 0 ? "st-since st-up" : diff < 0 ? "st-since st-down" : "st-since muted"}>
      {text}
      {since && <span className="muted"> {since}</span>}
    </small>
  );
}

function Body({ data, past, onOpenScreen }: { data: StrengthScreenData; past: boolean; onOpenScreen: Props["onOpenScreen"] }) {
  const details = (id: StrengthDetail) => (past ? undefined : () => onOpenScreen(id));
  const { snap, lifts, base, baseLifts, baseDate } = data;
  const celebration = useClubCelebration(snap.trainingMaxTotal, !past);
  const total = snap.trainingMaxTotal;
  const target = nextMilestone(total);
  const scoreOf = (s: typeof snap) =>
    s.fullTotal !== null && s.bodyweightLbs !== null && s.sex !== null ? dotsScore(s.fullTotal, s.bodyweightLbs, s.sex) : null;
  const dots = scoreOf(snap);
  const baseDots = scoreOf(base);
  const score = dots === null ? null : gaugeScore(dots);
  const baseScore = baseDots === null ? null : gaugeScore(baseDots);
  // A total missing a lift would make the gain look far bigger than it was.
  const baseTotal = BIG_3.every((l) => base.trainingMax[l] !== null) ? base.trainingMaxTotal : null;
  const since = past ? undefined : `since ${shortMonth(baseDate)}`;
  const weakest = weakestRelativeLift(snap.current);

  return (
    <>
      {celebration}
      <section className="st-card">
        <CardHead title="Estimated 1RMs" sub="From your recent training" onDetails={details("one-rep-max")} />
        <div className="st-lifts">
          {BIG_4.map((l) => {
            const d = lifts[l];
            return (
              <button key={l} type="button" className="st-lift" onClick={details("one-rep-max")}>
                <span>{LIFT_LABELS[l]}</span>
                <b>
                  {d.current ?? "—"} <small>lb</small>
                </b>
                {past && baseLifts[l].current !== null && <span className="muted">Started {baseLifts[l].current} lb</span>}
                {d.current === null || baseLifts[l].current === null ? <span className="muted">No earlier data</span> : <Since from={baseLifts[l].current} to={d.current} since={since} />}
              </button>
            );
          })}
        </div>
      </section>

      <section className="st-card">
        <CardHead title="1000 lb club" sub="Squat + bench + deadlift training maxes" onDetails={details("club")} />
        <div className="st-head">
          <div>
            <b className="st-total">
              {total.toLocaleString()} <small>/ {target.toLocaleString()} lb</small>
            </b>
            <div className="muted">{target - total} lb to go</div>
            {past && baseTotal !== null && <div className="muted">Started {baseTotal.toLocaleString()} lb</div>}
            <Since from={baseTotal} to={total} since={since} />
          </div>
          <ProgressRing size={72} strokeWidth={7} fraction={total / CLUB_BASE} color="var(--accent)">
            <b>{Math.round((total / CLUB_BASE) * 100)}%</b>
          </ProgressRing>
        </div>
        <span className="pw__bar">
          <i style={{ width: `${milestoneProgress(total) * 100}%`, background: "var(--accent)" }} />
        </span>
        <div className="st-bars">
          {BIG_3.map((l) => (
            <div key={l}>
              <div className="st-head">
                <span style={{ color: LIFT_COLOR[l] }}>{LIFT_LABELS[l]}</span>
                <span className="st-pair">
                  <Since from={base.trainingMax[l]} to={snap.trainingMax[l]} since={past ? undefined : ""} />
                  <b>
                    {past && base.trainingMax[l] !== null && <span className="muted st-from">{base.trainingMax[l]} → </span>}
                    {snap.trainingMax[l] === null ? "No data yet" : `${snap.trainingMax[l]} lb`}
                  </b>
                </span>
              </div>
              <Barbell weight={snap.trainingMax[l] ?? 0} color={LIFT_COLOR[l]} label={LIFT_LABELS[l]} />
            </div>
          ))}
        </div>
        {total >= CLUB_BASE && <p className="st-note">You're in the 1000 lb club.</p>}
      </section>

      <div className="st-cols">
        <section className="st-card">
          <CardHead title="Strength score" sub="DOTS: your total for your bodyweight" onDetails={details("strength-score")} />
          <div className="st-gauge">
            <svg viewBox="0 0 120 68" role="img" aria-label={score === null ? "No score yet" : `Strength score ${score} of 100`}>
              <path className="st-gauge__track" d="M10 62a50 50 0 0 1 100 0" pathLength={100} />
              {score !== null && <path className="st-gauge__fill" d="M10 62a50 50 0 0 1 100 0" pathLength={100} strokeDasharray={`${score} 100`} />}
            </svg>
            <div>
              <b>{score ?? "—"}</b>
              <span className="muted">/ 100</span>
            </div>
          </div>
          {dots === null ? (
            <p className="muted st-center">
              {snap.fullTotal === null ? "Needs a squat, bench and deadlift number." : snap.sex === null ? "Set your sex in your profile under Details." : "Log your bodyweight to see it."}
            </p>
          ) : (
            <>
              <p className="st-center">
                <span className="st-pill">{gaugeLabel(dots)}</span>
                <span className="muted">DOTS {dots.toFixed(1)}</span>
              </p>
              {baseScore !== null && (
                <p className="st-center">
                  {past && <span className="muted">Started {baseScore}</span>}
                  <Since from={baseScore} to={score} unit="pts" since={since} />
                </p>
              )}
            </>
          )}
        </section>

        <BodyMapCard data={data} onDetails={details("body-map")} />
      </div>

      {!past && (
        <section className="st-card">
          <button type="button" className="st-row" onClick={() => onOpenScreen("strength-score")}>
            <span>
              <b className="st-eyebrow">Strength tip</b>
              <span>
                {weakest
                  ? `${LIFT_LABELS[weakest]} is furthest behind your other lifts. Give it some extra attention.`
                  : snap.fullTotal === null
                    ? "Log squat, bench and deadlift to get a tip based on your lifts."
                    : "Your lifts are in balance. Keep adding weight or reps each week."}
              </span>
            </span>
            <span className="muted">›</span>
          </button>
          <button type="button" className="st-row" onClick={() => onOpenScreen("streak")}>
            <span>
              <b>Streak and PRs</b>
            </span>
            <span className="muted">›</span>
          </button>
        </section>
      )}
    </>
  );
}

const LEVEL_FILL: Record<TrainedLevel, string> = {
  heavy: "var(--accent)",
  moderate: "color-mix(in srgb, var(--accent) 50%, var(--surface))",
  light: "color-mix(in srgb, var(--text-muted) 40%, var(--surface))",
};

function BodyMapCard({ data, onDetails }: { data: StrengthScreenData; onDetails?: () => void }) {
  const [view, setView] = useState<"sessions" | "progress">("sessions");
  const { muscles, sessions } = data;

  const fill = (sub: Subgroup) =>
    view === "sessions" ? LEVEL_FILL[trainedLevel(sessions.get(sub) ?? 0)] : FILL[standing(muscles.sub[sub]?.pct ?? null, muscles.average)];

  const regions = (shapes: Shape[], ox: number) =>
    shapes.flatMap((sh) =>
      (sh.mirror ? [false, true] : [false]).map((mirrored) => (
        <path key={`${sh.sub}${mirrored}`} d={sh.d} fill={fill(sh.sub)} transform={`translate(${mirrored ? ox + 120 : ox} 0)${mirrored ? " scale(-1 1)" : ""}`}>
          <title>{view === "sessions" ? `${SUB_LABELS[sh.sub]}: ${+(sessions.get(sh.sub) ?? 0).toFixed(2)} a week` : SUB_LABELS[sh.sub]}</title>
        </path>
      )),
    );

  const legend =
    view === "sessions"
      ? [
          ["Heavy (2+ a week)", LEVEL_FILL.heavy],
          ["Moderate (1–2)", LEVEL_FILL.moderate],
          ["Light (under 1)", LEVEL_FILL.light],
        ]
      : [
          ["Ahead", FILL.ahead],
          ["Even", FILL.even],
          ["Lagging", FILL.lagging],
        ];

  return (
    <section className="st-card">
      <CardHead title="Body map" sub={view === "sessions" ? "How often, last 4 weeks" : "Progress, last 12 weeks"} onDetails={onDetails} />
      <div className="bwe__chips">
        {(["sessions", "progress"] as const).map((v) => (
          <button key={v} type="button" className={view === v ? "bwe__chip bwe__chip--on" : "bwe__chip"} onClick={() => setView(v)}>
            {v === "sessions" ? "Sessions" : "Progress"}
          </button>
        ))}
      </div>
      <svg className="st-map" viewBox="0 0 250 224" role="img" aria-label="Front and back muscle map">
        <Silhouette ox={0} />
        <Silhouette ox={130} />
        {regions(FRONT, 0)}
        {regions(BACK, 130)}
      </svg>
      <div className="st-legend">
        {legend.map(([label, color]) => (
          <span key={label}>
            <i style={{ background: color }} />
            {label}
          </span>
        ))}
      </div>
      {muscles.untaggedCount > 0 && onDetails && (
        <button type="button" className="link-button" onClick={onDetails}>
          {muscles.untaggedCount} exercise{muscles.untaggedCount === 1 ? "" : "s"} still need a muscle group
        </button>
      )}
    </section>
  );
}
