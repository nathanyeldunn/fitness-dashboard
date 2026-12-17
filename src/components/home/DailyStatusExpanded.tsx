import { useEffect, useState } from "react";
import { COMPONENT_LABEL, COMPONENT_TARGET, describeComponent } from "../../lib/dailyStatus/describe";
import { computeDailyStatus } from "../../lib/dailyStatus/compute";
import type { ComponentKey, DailyStatus, DailyStatusInputs } from "../../lib/dailyStatus/types";
import { addDaysISO, todayISO } from "../../lib/dateUtils";
import { getDailyStatusInputs } from "../../lib/db/dailyStatusInputs";
import { Sheet } from "../Sheet";
import { DateStepper } from "./DateStepper";
import { ExpandedShell } from "./ExpandedShell";
import { ProgressRing } from "./ProgressRing";

const ACCENT = "var(--accent)";
const WARN = "var(--warning)";

interface Loaded {
  date: string;
  inputs: DailyStatusInputs;
  status: DailyStatus;
  trend: { date: string; score: number | null }[];
}

const dayLetter = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString(undefined, { weekday: "short", timeZone: "UTC" });

async function load(date: string): Promise<Loaded> {
  const dates = Array.from({ length: 7 }, (_, i) => addDaysISO(date, i - 6));
  const all = await Promise.all(dates.map(getDailyStatusInputs));
  const statuses = all.map(computeDailyStatus);
  return {
    date,
    inputs: all[6],
    status: statuses[6],
    trend: dates.map((d, i) => ({ date: d, score: statuses[i].final === null ? null : Math.round(statuses[i].final) })),
  };
}

/** Daily Status: the 0-100 score, what built it, why it was capped, and the last 7 days. Rows open the view that fixes them. */
export function DailyStatusExpanded({ onBack, onOpen, initialDate, backLabel }: { onBack: () => void; onOpen: (id: string) => void; initialDate?: string; backLabel?: string }) {
  const [date, setDate] = useState(initialDate ?? todayISO());
  const [data, setData] = useState<Loaded | null>(null);
  const [info, setInfo] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void load(date).then((d) => !cancelled && setData(d));
    return () => {
      cancelled = true;
    };
  }, [date]);

  const shell = (children: React.ReactNode) => (
    <ExpandedShell title="Daily status" onBack={onBack} backLabel={backLabel}>
      <div className="expanded__body">
        <DateStepper date={date} onChange={setDate} />
        {children}
      </div>
    </ExpandedShell>
  );
  if (!data || data.date !== date) return shell(null);

  const { status, inputs, trend } = data;
  const final = status.final === null ? null : Math.round(status.final);
  const raw = status.raw === null ? null : Math.round(status.raw);
  const capNames = status.capReasons.map((k) => COMPONENT_LABEL[k].toLowerCase()).join(" and ");

  return (
    <>
      {shell(
        <>
          <section className="expanded__card ds__hero">
            <ProgressRing size={150} fraction={(final ?? 0) / 100} color={ACCENT} strokeWidth={12}>
              <div className="ds__score">{final ?? "—"}</div>
              {status.label && <div className="muted">{status.label}</div>}
            </ProgressRing>
            <span className="muted">
              {final === null
                ? "Not enough data yet. Log the items below to start your score."
                : status.presentCount < 6
                  ? `Based on ${status.presentCount} of 6 · ${status.missing.map((k) => COMPONENT_LABEL[k]).join(", ")} not logged`
                  : "Based on all 6"}
            </span>
            <button type="button" className="link-button" onClick={() => setInfo(true)}>
              How it's calculated
            </button>
          </section>

          {status.capped && (
            <section className="expanded__card ds__cap">
              <div className="expanded__row">
                <strong>Score capped at 70</strong>
                <span className="expanded__pill">Raw {raw}</span>
              </div>
              <span className="muted">Your {capNames} scored under 50. A poor result there holds the day at 70 whatever else you did.</span>
            </section>
          )}

          <section className="expanded__card">
            <h3>Contributors</h3>
            {status.components.map((c) => {
              return (
                <button key={c.key} type="button" className="ds__row" onClick={() => onOpen(COMPONENT_TARGET[c.key as ComponentKey])}>
                  <span className="expanded__row">
                    <span>
                      {COMPONENT_LABEL[c.key]} <span className="muted">{c.weight}%</span>
                    </span>
                    <strong className={c.score === null ? "muted" : undefined}>{c.score === null ? "—" : Math.round(c.score)}</strong>
                  </span>
                  <span className="ds__bar">
                    <i style={{ width: `${c.score ?? 0}%`, background: c.score !== null && c.score < 50 ? WARN : ACCENT }} />
                  </span>
                  <span className={c.score === null ? "ds__prompt" : "muted"}>{describeComponent(c.key, inputs, c)}</span>
                  {c.flags.map((f) => (
                    <span key={f} className="ds__flag">
                      {f}
                    </span>
                  ))}
                </button>
              );
            })}
          </section>

          <section className="expanded__card">
            <h3>Last 7 days</h3>
            <div className="ds__trend">
              {trend.map((t) => (
                <button key={t.date} type="button" className={t.date === date ? "ds__day ds__day--on" : "ds__day"} onClick={() => setDate(t.date)} aria-label={`${t.date}: ${t.score ?? "no score"}`}>
                  <span className="ds__num">{t.score ?? "—"}</span>
                  <span className="ds__col">
                    <i style={{ height: `${t.score ?? 0}%` }} />
                  </span>
                  <span className="muted">{dayLetter(t.date)}</span>
                </button>
              ))}
            </div>
            <span className="muted">Past days use today's goals. Today's nutrition is scored against a pace until 9 PM.</span>
          </section>
        </>,
      )}
      {info && (
        <Sheet onClose={() => setInfo(false)}>
          <div className="ds__info">
            <h2>How daily status works</h2>
            <p className="muted">A 0-100 score from six parts. Anything you haven't logged is left out and the rest rescale, never counted as zero.</p>
            <ul>
              <li>Sleep 25%: duration against your target, plus how rested you felt.</li>
              <li>Nutrition 20%: protein against your goal. Today is judged against a pace until 9 PM.</li>
              <li>Training 18%: sessions in the last 7 days, plus volume against recent weeks.</li>
              <li>Recovery 15%: cardio and sauna days against your weekly goals.</li>
              <li>Strength 12%: 30-day change in your total, plus distance to the 1000 lb club.</li>
              <li>Consistency 10%: logging food and weight, plus progress toward your goal mode.</li>
            </ul>
            <p className="muted">If Sleep or Nutrition scores under 50, the day is capped at 70. Under 50 is Poor, 50-74 Fair, 75-89 Good, 90+ Excellent. With under half the weight logged you see "Not enough data".</p>
          </div>
        </Sheet>
      )}
    </>
  );
}
