import { useEffect, useState } from "react";
import { addDaysISO, todayISO } from "../../lib/dateUtils";
import { getGoalSettings } from "../../lib/db/goals";
import { addWater, deleteWaterEntry, getWaterEntriesInRange, logWater } from "../../lib/db/water";
import { GoalSettingsForm } from "../GoalSettingsForm";
import { Sheet } from "../Sheet";
import { DateStepper } from "./DateStepper";
import { useEmbeddedDate } from "./embedded";
import { ExpandedShell } from "./ExpandedShell";
import { ProgressRing } from "./ProgressRing";

const WATER = "var(--accent)";
const r1 = (n: number) => Math.round(n * 10) / 10;
const PRESETS = [8, 16, 32];

/** Expanded view of the Water widget: add water for any day, fix the total, and see the week. */
export function WaterExpanded({ onBack }: { onBack: () => void }) {
  const embeddedDate = useEmbeddedDate();
  const [date, setDate] = useState(embeddedDate ?? todayISO());
  const [version, setVersion] = useState(0);
  const [goalOz, setGoalOz] = useState(128);
  const [week, setWeek] = useState<{ date: string; oz: number }[]>([]);
  const [custom, setCustom] = useState("");
  const [exact, setExact] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [goalsOpen, setGoalsOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const start = addDaysISO(date, -6);
    void Promise.all([getGoalSettings(), getWaterEntriesInRange(start, date)]).then(([goals, entries]) => {
      if (cancelled) return;
      setGoalOz(goals.waterGoalGal * 128);
      const byDate = new Map(entries.map((e) => [e.loggedDate, e.ounces]));
      setWeek(Array.from({ length: 7 }, (_, i) => ({ date: addDaysISO(start, i), oz: byDate.get(addDaysISO(start, i)) ?? 0 })));
    });
    return () => {
      cancelled = true;
    };
  }, [date, version]);

  const refresh = () => setVersion((v) => v + 1);
  const oz = week.length > 0 ? week[6].oz : 0;
  const toGo = Math.max(0, goalOz - oz);
  const logged = week.filter((d) => d.oz > 0);
  const avg = logged.length > 0 ? logged.reduce((n, d) => n + d.oz, 0) / logged.length : 0;
  const maxVal = Math.max(goalOz, ...week.map((d) => d.oz), 1);

  async function add(amount: number) {
    if (!Number.isFinite(amount) || amount <= 0) return;
    await addWater(date, amount);
    refresh();
  }

  return (
    <ExpandedShell title="Water" onBack={onBack}>
      <div className="expanded__body">
        <DateStepper
          date={date}
          onChange={(d) => {
            setDate(d);
            setExact(null);
            setConfirmClear(false);
          }}
        />

        <section className="expanded__card pe__hero">
          <ProgressRing size={150} strokeWidth={13} fraction={goalOz > 0 ? oz / goalOz : 0} color={WATER}>
            <b className="pe__ring-value">{r1(oz)}</b>
            <span className="pw__ring-sub">of {r1(goalOz)} oz</span>
          </ProgressRing>
          <span className="muted">
            {toGo > 0 ? `${r1(toGo)} oz to go` : "Goal reached"} · {(oz / 128).toFixed(2)} gal
          </span>
          <div className="we__presets">
            {PRESETS.map((n) => (
              <button key={n} type="button" className="expanded__primary" onClick={() => void add(n)}>
                + {n}
              </button>
            ))}
          </div>
          <form
            className="we__custom"
            onSubmit={(e) => {
              e.preventDefault();
              void add(parseFloat(custom)).then(() => setCustom(""));
            }}
          >
            <input type="number" inputMode="decimal" min="0" step="1" placeholder="Custom oz" value={custom} onChange={(e) => setCustom(e.target.value)} />
            <button type="submit" className="expanded__secondary" disabled={!custom.trim()}>
              Add
            </button>
          </form>
        </section>

        <section className="expanded__card">
          <div className="expanded__row">
            <h3>Last 7 days</h3>
            <span className="muted">{logged.length > 0 ? `avg ${Math.round(avg)} oz` : "No days logged"}</span>
          </div>
          <div className="pe__chart" aria-label="Water for the last seven days">
            <span className="pe__goal" style={{ bottom: `${(goalOz / maxVal) * 100}%` }} />
            {week.map((d) => (
              <div key={d.date} className="pe__col">
                <i className={d.date === date ? "pe__bar pe__bar--sel we__bar" : "pe__bar we__bar"} style={{ height: `${(d.oz / maxVal) * 100}%` }} />
              </div>
            ))}
          </div>
          <div className="expanded__row muted pe__axis">
            <span>{week[0] && new Date(`${week[0].date}T00:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" })}</span>
            <span>Goal {r1(goalOz)} oz</span>
            <span>{date === todayISO() ? "Today" : new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" })}</span>
          </div>
        </section>

        <section className="expanded__card">
          {exact === null ? (
            <button type="button" className="expanded__row expanded__linkrow" onClick={() => setExact(String(r1(oz)))}>
              <span>Fix the total</span>
              <span className="muted">Set exact amount ›</span>
            </button>
          ) : (
            <form
              className="we__custom"
              onSubmit={(e) => {
                e.preventDefault();
                const v = parseFloat(exact);
                if (!Number.isFinite(v) || v < 0) return;
                void logWater(date, v).then(() => {
                  setExact(null);
                  refresh();
                });
              }}
            >
              <input type="number" inputMode="decimal" min="0" step="1" value={exact} aria-label="Exact total in ounces" onChange={(e) => setExact(e.target.value)} />
              <button type="submit" className="expanded__secondary">
                Set total
              </button>
              <button type="button" className="link-button" onClick={() => setExact(null)}>
                Cancel
              </button>
            </form>
          )}
          {oz > 0 &&
            (confirmClear ? (
              <div className="expanded__row">
                <span>Clear this day's water?</span>
                <span>
                  <button
                    type="button"
                    className="link-button lf__remove"
                    onClick={() =>
                      void deleteWaterEntry(date).then(() => {
                        setConfirmClear(false);
                        refresh();
                      })
                    }
                  >
                    Clear
                  </button>{" "}
                  <button type="button" className="link-button" onClick={() => setConfirmClear(false)}>
                    Cancel
                  </button>
                </span>
              </div>
            ) : (
              <button type="button" className="expanded__row expanded__linkrow lf__remove" onClick={() => setConfirmClear(true)}>
                <span>Clear this day's water</span>
              </button>
            ))}
          <button type="button" className="expanded__row expanded__linkrow" onClick={() => setGoalsOpen(true)}>
            <span>Edit water goal</span>
            <span className="muted">›</span>
          </button>
        </section>
      </div>

      {goalsOpen && (
        <Sheet
          onClose={() => {
            setGoalsOpen(false);
            refresh();
          }}
        >
          <div className="progressive-overload-sheet__header">
            <h2>Goals</h2>
            <button
              type="button"
              className="link-button"
              onClick={() => {
                setGoalsOpen(false);
                refresh();
              }}
            >
              Done
            </button>
          </div>
          <GoalSettingsForm />
        </Sheet>
      )}
    </ExpandedShell>
  );
}
