import { useEffect, useState, type ChangeEvent } from "react";
import { addDaysISO, todayISO } from "../../lib/dateUtils";
import { getGoalSettings, updateGoalSettings } from "../../lib/db/goals";
import { addRecoveryMinutes, getRecoveryEntriesInRange, hasEverLogged, setRecoveryMinutes } from "../../lib/db/recovery";
import type { GoalSettingsRecord, RecoveryKind, SleepEntryRecord } from "../../lib/db/schema";
import { deleteSleepEntry, getSleepEntriesInRange, logSleep, sleepDurationMin } from "../../lib/db/sleep";
import { durationScore } from "../../lib/dailyStatus/sleep";
import { Sheet } from "../Sheet";
import { emitHomeDataChanged } from "./dataBus";
import { DateStepper } from "./DateStepper";
import { ExpandedShell } from "./ExpandedShell";

const SLEEP = "#8b5cf6";
const COOL = "#3b99fc";
const HEAT = "#ff9f0a";
const r1 = (n: number) => Math.round(n * 10) / 10;

function fmtDuration(min: number): string {
  return `${Math.floor(min / 60)}h ${String(Math.round(min % 60)).padStart(2, "0")}m`;
}

function fmtTime(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

interface Data {
  /** The date this data was loaded for; cards only render once it matches the visible date. */
  date: string;
  goals: GoalSettingsRecord;
  /** Seven wake dates ending on `date`, oldest first. */
  nights: { date: string; entry: SleepEntryRecord | undefined }[];
  /** Minutes per day for the same seven days, per modality. */
  minutes: Record<RecoveryKind, number[]>;
  adopted: Record<RecoveryKind, boolean>;
  /** Most recent night before the visible one, used to prefill bed/wake times. */
  lastTimes: { bed: string; wake: string } | null;
}

interface Props {
  onBack: () => void;
  /** Opens on this date (e.g. from a Calendar day) instead of today. */
  initialDate?: string;
}

/** Recovery: log last night's sleep and cardio/sauna minutes for any day, with the week at a glance. */
export function RecoveryExpanded({ onBack, initialDate }: Props) {
  const [date, setDate] = useState(initialDate ?? todayISO());
  const [version, setVersion] = useState(0);
  const [data, setData] = useState<Data | null>(null);
  const [targetsOpen, setTargetsOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const start = addDaysISO(date, -6);
    void Promise.all([
      getGoalSettings(),
      getSleepEntriesInRange(addDaysISO(date, -40), date),
      getRecoveryEntriesInRange(start, date),
      hasEverLogged("cardio"),
      hasEverLogged("sauna"),
    ]).then(([goals, sleepRows, recRows, cardioEver, saunaEver]) => {
      if (cancelled) return;
      const byDate = new Map(sleepRows.map((s) => [s.wakeDate, s]));
      const days = Array.from({ length: 7 }, (_, i) => addDaysISO(start, i));
      const minutes = { cardio: days.map(() => 0), sauna: days.map(() => 0) } as Record<RecoveryKind, number[]>;
      for (const r of recRows) {
        const idx = days.indexOf(r.loggedDate);
        if (idx >= 0) minutes[r.kind][idx] = r.minutes;
      }
      const prior = sleepRows.filter((s) => s.wakeDate < date).sort((a, b) => b.wakeDate.localeCompare(a.wakeDate))[0];
      setData({
        date,
        goals,
        nights: days.map((d) => ({ date: d, entry: byDate.get(d) })),
        minutes,
        adopted: { cardio: cardioEver, sauna: saunaEver },
        lastTimes: prior ? { bed: prior.bedTime, wake: prior.wakeTime } : null,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [date, version]);

  const refresh = () => {
    setVersion((v) => v + 1);
    emitHomeDataChanged();
  };

  return (
    <ExpandedShell title="Recovery" onBack={onBack}>
      <div className="expanded__body">
        <DateStepper date={date} onChange={setDate} />
        {data && data.date === date && (
          <>
            <SleepCard key={`sleep-${date}`} date={date} data={data} onChanged={refresh} />
            <ModalityCard key={`cardio-${date}`} kind="cardio" date={date} data={data} onChanged={refresh} />
            <ModalityCard key={`sauna-${date}`} kind="sauna" date={date} data={data} onChanged={refresh} />
            <section className="expanded__card">
              <button type="button" className="expanded__row expanded__linkrow" onClick={() => setTargetsOpen(true)}>
                <span>Edit recovery targets</span>
                <span className="muted">›</span>
              </button>
            </section>
          </>
        )}
      </div>
      {targetsOpen && data && (
        <Sheet
          onClose={() => {
            setTargetsOpen(false);
            refresh();
          }}
        >
          <div className="progressive-overload-sheet__header">
            <h2>Recovery targets</h2>
            <button
              type="button"
              className="link-button"
              onClick={() => {
                setTargetsOpen(false);
                refresh();
              }}
            >
              Done
            </button>
          </div>
          <RecoveryTargetsForm goals={data.goals} />
        </Sheet>
      )}
    </ExpandedShell>
  );
}

function SleepCard({ date, data, onChanged }: { date: string; data: Data; onChanged: () => void }) {
  const entry = data.nights[6].entry;
  const { goals } = data;
  const [editing, setEditing] = useState(!entry);
  const [bed, setBed] = useState(entry?.bedTime ?? data.lastTimes?.bed ?? "");
  const [wake, setWake] = useState(entry?.wakeTime ?? data.lastTimes?.wake ?? "");
  const [rested, setRested] = useState<number | null>(entry?.rested ?? null);
  const [error, setError] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const previewMin = bed && wake ? sleepDurationMin(bed, wake) : null;
  const maxBar = 12 * 60;

  async function save() {
    const err = await logSleep(date, bed, wake, rested);
    if (err) {
      setError(err);
      return;
    }
    setError(null);
    setEditing(false);
    onChanged();
  }

  const logged = data.nights.filter((n) => n.entry);
  const avg = logged.length > 0 ? logged.reduce((s, n) => s + (n.entry as SleepEntryRecord).durationMin, 0) / logged.length : 0;

  return (
    <section className="expanded__card">
      <div className="expanded__row">
        <h3>Sleep</h3>
        <span className="muted">Night ending {date === todayISO() ? "this morning" : "this day"}</span>
      </div>

      {entry && !editing ? (
        <>
          <div className="rc__big" style={{ color: SLEEP }}>
            {fmtDuration(entry.durationMin)}
          </div>
          <span className="muted">
            {fmtTime(entry.bedTime)} to {fmtTime(entry.wakeTime)} · {entry.rested !== null ? `Rested ${entry.rested}/10` : "No rested rating"}
          </span>
          <div className="expanded__actions">
            <button type="button" className="expanded__secondary" onClick={() => setEditing(true)}>
              Edit
            </button>
            {confirmClear ? (
              <button
                type="button"
                className="expanded__secondary lf__remove"
                onClick={() =>
                  void deleteSleepEntry(date).then(() => {
                    setConfirmClear(false);
                    onChanged();
                  })
                }
              >
                Confirm clear
              </button>
            ) : (
              <button type="button" className="expanded__secondary lf__remove" onClick={() => setConfirmClear(true)}>
                Clear
              </button>
            )}
          </div>
        </>
      ) : (
        <>
          <div className="rc__times">
            <label>
              Went to bed
              <input type="time" value={bed} onChange={(e) => setBed(e.target.value)} />
            </label>
            <label>
              Woke up
              <input type="time" value={wake} onChange={(e) => setWake(e.target.value)} />
            </label>
          </div>
          {previewMin !== null && (
            <span className="muted">
              {fmtDuration(previewMin)} · {durationScore(previewMin / 60, goals.sleepTargetMinH, goals.sleepTargetMaxH) >= 100 ? "In your target window" : `Target ${goals.sleepTargetMinH}-${goals.sleepTargetMaxH} h`}
            </span>
          )}
          <div>
            <span className="muted">How rested do you feel? </span>
            <strong>{rested === null ? "Not rated" : `${rested}/10`}</strong>
            <div className="rc__rate" role="group" aria-label="Rested feeling, 1 to 10">
              {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                <button key={n} type="button" className={rested === n ? "rc__rate-btn rc__rate-btn--on" : "rc__rate-btn"} onClick={() => setRested(rested === n ? null : n)}>
                  {n}
                </button>
              ))}
            </div>
          </div>
          {error && <span className="rc__error">{error}</span>}
          <div className="expanded__actions">
            <button type="button" className="expanded__primary rc__save" onClick={() => void save()} disabled={!bed || !wake}>
              Save sleep
            </button>
            {entry && (
              <button type="button" className="expanded__secondary" onClick={() => setEditing(false)}>
                Cancel
              </button>
            )}
          </div>
        </>
      )}

      <div className="expanded__row" style={{ marginTop: 6 }}>
        <h3>Last 7 nights</h3>
        <span className="muted">{logged.length > 0 ? `avg ${fmtDuration(avg)}` : "None logged"}</span>
      </div>
      <div className="pe__chart" aria-label="Sleep duration for the last seven nights">
        <span className="pe__goal" style={{ bottom: `${(goals.sleepTargetMinH * 60 / maxBar) * 100}%` }} />
        {data.nights.map((n) => (
          <div key={n.date} className="pe__col">
            <i className={n.date === date ? "pe__bar pe__bar--sel rc__bar" : "pe__bar rc__bar"} style={{ height: `${((n.entry?.durationMin ?? 0) / maxBar) * 100}%` }} />
          </div>
        ))}
      </div>
      <div className="expanded__row muted pe__axis">
        <span>{new Date(`${data.nights[0].date}T00:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" })}</span>
        <span>Line = {goals.sleepTargetMinH} h</span>
        <span>{date === todayISO() ? "Today" : new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" })}</span>
      </div>
    </section>
  );
}

function ModalityCard({ kind, date, data, onChanged }: { kind: RecoveryKind; date: string; data: Data; onChanged: () => void }) {
  const label = kind === "cardio" ? "Cardio" : "Sauna";
  const color = kind === "cardio" ? COOL : HEAT;
  const goalMin = kind === "cardio" ? data.goals.cardioMinutesGoal : data.goals.saunaMinutesGoal;
  const goalDays = kind === "cardio" ? data.goals.cardioDaysGoal : data.goals.saunaDaysGoal;
  const presets = kind === "cardio" ? [5, 10, 15] : [10, 20, 30];
  const week = data.minutes[kind];
  const today = week[6];
  const credit = week.reduce((s, m) => s + Math.min(1, m / goalMin), 0);
  const [custom, setCustom] = useState("");
  const [exact, setExact] = useState<string | null>(null);

  async function add(n: number) {
    if (!Number.isFinite(n) || n <= 0) return;
    await addRecoveryMinutes(date, kind, n);
    onChanged();
  }

  return (
    <section className="expanded__card">
      <div className="expanded__row">
        <h3>{label}</h3>
        <span className="muted">Goal {goalMin} min · {goalDays} days/week</span>
      </div>
      <div className="expanded__row">
        <div className="rc__big" style={{ color }}>
          {Math.round(today)}
          <span className="rc__unit"> min</span>
        </div>
        <span className="muted">{today >= goalMin ? "Day goal met" : `${Math.max(0, Math.round(goalMin - today))} min to goal`}</span>
      </div>
      <div className="dh__bar">
        <i style={{ width: `${Math.min(100, (today / goalMin) * 100)}%`, background: color }} />
      </div>
      <div className="we__presets">
        {presets.map((n) => (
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
        <input type="number" inputMode="decimal" min="0" step="1" placeholder="Custom minutes" value={custom} onChange={(e) => setCustom(e.target.value)} />
        <button type="submit" className="expanded__secondary" disabled={!custom.trim()}>
          Add
        </button>
      </form>

      <div className="expanded__row" style={{ marginTop: 4 }}>
        <h3>Last 7 days</h3>
        <span className="muted">
          {data.adopted[kind] ? `${r1(credit)} of ${goalDays} days` : "Not started yet"}
        </span>
      </div>
      <div className="ske__strip" aria-label={`${label} credit for the last seven days`}>
        {week.map((m, i) => {
          const c = Math.min(1, m / goalMin);
          return <span key={i} className="ske__cell" style={{ background: c >= 1 ? "var(--success)" : c > 0 ? color : undefined, opacity: c > 0 && c < 1 ? 0.5 + c / 2 : 1 }} />;
        })}
      </div>

      {exact === null ? (
        <button type="button" className="expanded__row expanded__linkrow" onClick={() => setExact(String(Math.round(today)))}>
          <span>Fix the total</span>
          <span className="muted">Set exact minutes (0 clears) ›</span>
        </button>
      ) : (
        <form
          className="we__custom"
          onSubmit={(e) => {
            e.preventDefault();
            const v = parseFloat(exact);
            if (!Number.isFinite(v) || v < 0) return;
            void setRecoveryMinutes(date, kind, v).then(() => {
              setExact(null);
              onChanged();
            });
          }}
        >
          <input type="number" inputMode="decimal" min="0" step="1" value={exact} aria-label={`Exact ${label.toLowerCase()} minutes`} onChange={(e) => setExact(e.target.value)} />
          <button type="submit" className="expanded__secondary">
            Set total
          </button>
          <button type="button" className="link-button" onClick={() => setExact(null)}>
            Cancel
          </button>
        </form>
      )}
    </section>
  );
}

function RecoveryTargetsForm({ goals }: { goals: GoalSettingsRecord }) {
  const [v, setV] = useState({
    sleepMin: String(goals.sleepTargetMinH),
    sleepMax: String(goals.sleepTargetMaxH),
    cardioMin: String(goals.cardioMinutesGoal),
    cardioDays: String(goals.cardioDaysGoal),
    saunaMin: String(goals.saunaMinutesGoal),
    saunaDays: String(goals.saunaDaysGoal),
  });
  const [saved, setSaved] = useState(false);
  const n = (s: string) => parseFloat(s);
  const set = (k: keyof typeof v) => (e: ChangeEvent<HTMLInputElement>) => setV((p) => ({ ...p, [k]: e.target.value }));

  // Sleep minimum must stay above 4 h and the maximum below 12 h: those are the zero points of the duration score.
  const sleepOk = n(v.sleepMin) >= 5 && n(v.sleepMin) <= 10 && n(v.sleepMax) > n(v.sleepMin) && n(v.sleepMax) <= 11.5;
  const recOk =
    [v.cardioMin, v.saunaMin].every((s) => n(s) >= 1 && n(s) <= 180) && [v.cardioDays, v.saunaDays].every((s) => Number.isInteger(n(s)) && n(s) >= 1 && n(s) <= 7);
  const valid = sleepOk && recOk;

  async function save() {
    if (!valid) return;
    await updateGoalSettings({
      sleepTargetMinH: n(v.sleepMin),
      sleepTargetMaxH: n(v.sleepMax),
      cardioMinutesGoal: n(v.cardioMin),
      cardioDaysGoal: n(v.cardioDays),
      saunaMinutesGoal: n(v.saunaMin),
      saunaDaysGoal: n(v.saunaDays),
    });
    emitHomeDataChanged();
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  }

  return (
    <div className="goals-view__edit">
      <label>
        Sleep target, minimum (hours)
        <input type="number" inputMode="decimal" min="5" max="10" step="0.25" value={v.sleepMin} onChange={set("sleepMin")} />
      </label>
      <label>
        Sleep target, maximum (hours)
        <input type="number" inputMode="decimal" min="5" max="11.5" step="0.25" value={v.sleepMax} onChange={set("sleepMax")} />
      </label>
      <label>
        Cardio minutes per day
        <input type="number" inputMode="numeric" min="1" max="180" step="1" value={v.cardioMin} onChange={set("cardioMin")} />
      </label>
      <label>
        Cardio days per week
        <input type="number" inputMode="numeric" min="1" max="7" step="1" value={v.cardioDays} onChange={set("cardioDays")} />
      </label>
      <label>
        Sauna minutes per day
        <input type="number" inputMode="numeric" min="1" max="180" step="1" value={v.saunaMin} onChange={set("saunaMin")} />
      </label>
      <label>
        Sauna days per week
        <input type="number" inputMode="numeric" min="1" max="7" step="1" value={v.saunaDays} onChange={set("saunaDays")} />
      </label>
      {!sleepOk && <span className="rc__error">Sleep minimum 5 to 10 h; maximum above it, up to 11.5 h.</span>}
      <button type="button" className="primary" onClick={() => void save()} disabled={!valid}>
        {saved ? "Saved" : "Save targets"}
      </button>
    </div>
  );
}
