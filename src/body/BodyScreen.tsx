import { useState, type ReactNode } from "react";
import { IconHeart, IconMoon, IconSauna, IconTrends } from "../components/icons";
import { ProgressRing } from "../components/home/ProgressRing";
import { fmtDuration } from "../lib/dailyStatus/describe";
import { todayISO } from "../lib/dateUtils";
import { logBodyWeight } from "../lib/db/bodyWeight";
import { useDbData } from "../timeline/useDbData";
import { loadBody, type BodyData } from "./bodyData";
import { TrendChart } from "./TrendChart";
import "../strength/strength.css";
import "./body.css";

export type BodyDetail = "bodyweight" | "recovery" | "trends";

interface Props {
  onOpenScreen: (id: BodyDetail) => void;
}

export function BodyScreen({ onOpenScreen }: Props) {
  const today = todayISO();
  const data = useDbData(today, () => loadBody(today));
  return (
    <div className="strength">
      <p className="tl-eyebrow st-eyebrow">Body</p>
      {data && <Cards data={data} onOpenScreen={onOpenScreen} />}
    </div>
  );
}

/** "↓ 0.6 lb vs last week". Body weight going up or down is neither good nor bad, so no color unless asked. */
function Delta({ value, unit = "", since, colored }: { value: number | null; unit?: string; since: string; colored?: boolean }) {
  if (value === null) return null;
  const tone = !colored || value === 0 ? "" : value > 0 ? "st-up" : "st-down";
  return (
    <span className="bd-delta">
      <b className={tone}>
        {value > 0 ? "↑" : value < 0 ? "↓" : "="} {Math.abs(value)}
        {unit}
      </b>{" "}
      {since}
    </span>
  );
}

function Tile({ icon, title, onClick, children }: { icon: ReactNode; title: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="st-card bd-tile" onClick={onClick}>
      <span className="bd-title">
        {icon}
        {title}
      </span>
      {children}
    </button>
  );
}

function WeighIn({ today, logged }: { today: string; logged: number | null }) {
  const [input, setInput] = useState("");
  const value = parseFloat(input);
  const ok = Number.isFinite(value) && value > 0;
  return (
    <form
      className="we__custom"
      onSubmit={(e) => {
        e.preventDefault();
        if (ok) void logBodyWeight(today, value).then(() => setInput(""));
      }}
    >
      <input type="number" inputMode="decimal" min="0" step="0.1" aria-label="Today's weight in pounds" placeholder={logged === null ? "Today's weight" : `Today: ${logged} lb`} value={input} onChange={(e) => setInput(e.target.value)} />
      <button type="submit" className="expanded__secondary" disabled={!ok}>
        {logged === null ? "Log" : "Update"}
      </button>
    </form>
  );
}

function Cards({ data, onOpenScreen }: { data: BodyData; onOpenScreen: Props["onOpenScreen"] }) {
  const { today, weight, sleep, recovery } = data;
  const trendDiff = recovery.average !== null && recovery.before !== null ? recovery.average - recovery.before : null;
  const head = (title: string, sub: string, value: ReactNode, delta: ReactNode) => (
    <div className="bd-head">
      <div>
        <h2>{title}</h2>
        <span className="muted">{sub}</span>
      </div>
      <div className="bd-head__value">
        <b>
          {value ?? "—"} <small>lb</small>
        </b>
        {delta}
      </div>
    </div>
  );
  const details = (
    <button type="button" className="link-button bd-details" onClick={() => onOpenScreen("bodyweight")}>
      History and goal mode
    </button>
  );

  return (
    <>
      <section className="st-card">
        {head("Bodyweight trend", "7-day moving average", weight.average, <Delta value={weight.change} unit=" lb" since="vs last week" />)}
        {weight.weekAverages.length > 1 ? <TrendChart end={today} days={7} every={1} line={weight.weekAverages} dots /> : <p className="muted">Log a few weigh-ins to see a trend.</p>}
        <WeighIn today={today} logged={weight.today} />
        {details}
      </section>

      <div className="bd-pair">
        <Tile icon={<IconMoon width={16} height={16} />} title="Sleep" onClick={() => onOpenScreen("recovery")}>
          {sleep.night ? (
            <>
              <ProgressRing size={76} strokeWidth={7} fraction={sleep.night.score / 100} color="var(--accent)">
                <b className="bd-big">{sleep.night.score}</b>
              </ProgressRing>
              <b className="bd-big">{fmtDuration(sleep.night.durationMin)}</b>
              <span className="muted">
                {sleep.night.wakeDate === today ? "Last night" : "Latest night"}
                {sleep.night.rested === null ? "" : ` · rested ${sleep.night.rested}/10`}
              </span>
              {sleep.averageMin !== null && <span className="muted">7-night avg {fmtDuration(sleep.averageMin)}</span>}
              {sleep.score !== null && sleep.scoreBefore ? <Delta value={Math.round(((sleep.score - sleep.scoreBefore) / sleep.scoreBefore) * 100)} unit="%" since="vs last week" colored /> : null}
            </>
          ) : (
            <span className="muted">No sleep logged this week. Tap to log.</span>
          )}
        </Tile>

        <Tile icon={<IconTrends width={16} height={16} />} title="Recovery" onClick={() => onOpenScreen("recovery")}>
          <span>
            <b className="bd-score">{recovery.average ?? "—"}</b> <span className="muted">/100 avg</span>
          </span>
          <div className="bd-bars" aria-label="Recovery score for the last 7 days">
            {recovery.days.map((d) => (
              <span key={d.date}>
                <em>{d.score ?? ""}</em>
                <i style={{ height: `${(d.score ?? 0) * 0.7}px` }} />
                <span className="muted">{new Date(`${d.date}T00:00:00Z`).toLocaleDateString(undefined, { weekday: "narrow", timeZone: "UTC" })}</span>
              </span>
            ))}
          </div>
          <span className="muted">
            Last 7 days
            {trendDiff === null ? "" : trendDiff > 2 ? " · ↑ Improving" : trendDiff < -2 ? " · ↓ Declining" : " · Steady"}
          </span>
        </Tile>

        {(["cardio", "sauna"] as const).map((kind) => {
          const m = data[kind];
          const Icon = kind === "cardio" ? IconHeart : IconSauna;
          return (
            <Tile key={kind} icon={<Icon width={16} height={16} />} title={kind === "cardio" ? "Cardio" : "Sauna"} onClick={() => onOpenScreen("recovery")}>
              <ProgressRing size={76} strokeWidth={7} fraction={m.goal > 0 ? m.done / m.goal : 0} color="var(--accent)">
                <Icon width={26} height={26} />
              </ProgressRing>
              <span>
                <b className="bd-score">
                  {m.done} / {m.goal}
                </b>
              </span>
              <span className="muted">days this week</span>
              {m.adopted ? <Delta value={m.done - m.lastWeek} since="vs last week" colored /> : <span className="muted">Not started yet</span>}
            </Tile>
          );
        })}
      </div>

      <section className="st-card">
        {head("Weight trend", "30-day overview", weight.average, <Delta value={weight.monthChange} unit=" lb" since="vs 30 days ago" />)}
        {weight.month.length > 1 ? (
          <>
            <TrendChart end={today} days={30} every={7} line={weight.month.map((p) => ({ date: p.date, value: p.avg }))} daily={weight.month.map((p) => ({ date: p.date, value: p.raw }))} />
            <div className="bd-key muted">
              <span>
                <i /> 7-day average
              </span>
              <span>
                <i className="bd-key__dotted" /> Daily weight
              </span>
            </div>
          </>
        ) : (
          <p className="muted">Log a few weigh-ins to see a trend.</p>
        )}
      </section>

      <section className="st-card">
        <button type="button" className="st-row" onClick={() => onOpenScreen("trends")}>
          <span>
            <b>Compare trends</b>
            <span className="muted">Lay bodyweight, protein and more over each other</span>
          </span>
          <span className="muted">›</span>
        </button>
      </section>
    </>
  );
}
