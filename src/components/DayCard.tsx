import { useState } from "react";
import type { DayProposal } from "../lib/parser/types";

interface Props {
  day: DayProposal;
  onChange: (next: DayProposal) => void;
}

export function DayCard({ day, onChange }: Props) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className={`day-card ${day.included ? "" : "day-card--excluded"} confidence-${day.confidence}`}>
      <div className="day-card__row">
        <label className="day-card__include">
          <input
            type="checkbox"
            checked={day.included}
            onChange={(e) => onChange({ ...day, included: e.target.checked })}
          />
        </label>

        <input
          className="day-card__label"
          value={day.label}
          onChange={(e) => onChange({ ...day, label: e.target.value })}
        />

        <select
          value={day.kind}
          onChange={(e) => onChange({ ...day, kind: e.target.value as DayProposal["kind"] })}
        >
          <option value="training">Training day</option>
          <option value="rest">Rest day</option>
        </select>

        <span className="day-card__meta">
          rows {day.startRow}–{day.endRow}
          {day.kind === "training" && ` · ${day.exercises.length} exercise${day.exercises.length === 1 ? "" : "s"}`}
        </span>

        {day.confidence === "low" && <span className="badge badge--warn">review</span>}

        {day.kind === "training" && day.exercises.length > 0 && (
          <button type="button" className="link-button" onClick={() => setExpanded((v) => !v)}>
            {expanded ? "Hide" : "Show"} exercises
          </button>
        )}
      </div>

      {day.confidenceNotes.length > 0 && (
        <ul className="day-card__notes">
          {day.confidenceNotes.map((n, i) => (
            <li key={i}>{n}</li>
          ))}
        </ul>
      )}

      {expanded && day.exercises.length > 0 && (
        <div className="exercise-table-wrap">
          <table className="exercise-table">
            <thead>
              <tr>
                <th>Exercise</th>
                <th>Warm-up</th>
                <th>Working</th>
                <th>Reps</th>
                <th>Load</th>
                <th>%1RM</th>
                <th>RPE</th>
                <th>Rest</th>
                <th>Notes</th>
              </tr>
            </thead>
            <tbody>
              {day.exercises.map((ex) => (
                <tr key={ex.row}>
                  <td>{ex.exercise}</td>
                  <td>{ex.warmupSets ?? "—"}</td>
                  <td>{ex.workingSets ?? "—"}</td>
                  <td>{ex.reps ?? "—"}</td>
                  <td>{ex.load ?? "—"}</td>
                  <td>{ex.percent1RM ?? "—"}</td>
                  <td>{ex.rpe ?? "—"}</td>
                  <td>{ex.rest ?? "—"}</td>
                  <td className="exercise-table__notes">{ex.notes ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
