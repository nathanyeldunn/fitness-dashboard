import { useMemo, useState } from "react";
import type { ParsedWorkbook } from "../lib/parser/parseFile";
import type { DayProposal, SheetProposal, WeekProposal } from "../lib/parser/types";
import { buildExerciseRows } from "../lib/parser/detect";
import { importSheet } from "../lib/db/importPlan";
import { WeekCard } from "./WeekCard";

interface Props {
  parsed: ParsedWorkbook;
  onImported: (planId: string, planName: string) => void;
  onCancel: () => void;
}

let promotedIdCounter = 0;

export function ConfirmationScreen({ parsed, onImported, onCancel }: Props) {
  const [sheets, setSheets] = useState<SheetProposal[]>(parsed.proposal.sheets);
  const [activeIndex, setActiveIndex] = useState(0);
  const [planNames, setPlanNames] = useState<string[]>(parsed.proposal.sheets.map((s) => s.planNameGuess));
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeSheet = sheets[activeIndex];
  const planName = planNames[activeIndex];

  // A week header that matched but has nothing under it (no days, nothing
  // flagged) is just a divider row between real weeks — not missing data.
  // We keep it out of the reviewable list rather than showing an alarming
  // "no days detected" card for something that was never supposed to have days.
  const contentWeeks = activeSheet.weeks.filter((w) => w.days.length > 0 || w.flaggedBlocks.length > 0);
  const blankWeeks = activeSheet.weeks.filter((w) => w.days.length === 0 && w.flaggedBlocks.length === 0);

  const summary = useMemo(() => {
    let trainingDays = 0;
    let restDays = 0;
    let exercises = 0;
    for (const week of activeSheet.weeks) {
      for (const day of week.days) {
        if (!day.included) continue;
        if (day.kind === "training") {
          trainingDays += 1;
          exercises += day.exercises.length;
        } else {
          restDays += 1;
        }
      }
    }
    return { trainingDays, restDays, exercises, weeks: contentWeeks.length };
  }, [activeSheet, contentWeeks.length]);

  function updateSheet(next: SheetProposal) {
    setSheets((prev) => prev.map((s, i) => (i === activeIndex ? next : s)));
  }

  function updateWeek(weekId: string, next: WeekProposal) {
    updateSheet({ ...activeSheet, weeks: activeSheet.weeks.map((w) => (w.id === weekId ? next : w)) });
  }

  function promoteFlaggedBlock(weekId: string, blockId: string, kind: "training" | "rest") {
    const week = activeSheet.weeks.find((w) => w.id === weekId);
    if (!week) return;
    const block = week.flaggedBlocks.find((b) => b.id === blockId);
    if (!block) return;

    const ws = parsed.workbook.getWorksheet(activeSheet.sheetName);
    if (!ws) return;

    promotedIdCounter += 1;
    const exercises =
      kind === "training" ? buildExerciseRows(ws, block.startRow, block.endRow, week.columnMap) : [];

    const newDay: DayProposal = {
      id: `promoted-${promotedIdCounter}`,
      label: block.rawText.slice(0, 80) || `Row ${block.startRow}`,
      kind,
      startRow: block.startRow,
      endRow: block.endRow,
      confidence: "low",
      confidenceNotes: ["Promoted from a flagged block — please double-check the boundaries and fields."],
      exercises,
      included: true,
    };

    const days = [...week.days, newDay].sort((a, b) => a.startRow - b.startRow);
    const flaggedBlocks = week.flaggedBlocks.filter((b) => b.id !== blockId);
    updateWeek(weekId, { ...week, days, flaggedBlocks });
  }

  async function handleConfirm() {
    setImporting(true);
    setError(null);
    try {
      const planId = await importSheet(parsed.proposal, activeSheet, planName);
      onImported(planId, planName);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import failed.");
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="confirmation-screen">
      <div className="confirmation-screen__toolbar">
        <button type="button" className="link-button" onClick={onCancel}>
          ← Choose a different file
        </button>
      </div>

      {sheets.length > 1 && (
        <div className="sheet-tabs">
          {sheets.map((s, i) => (
            <button
              key={s.sheetName}
              type="button"
              className={i === activeIndex ? "sheet-tab sheet-tab--active" : "sheet-tab"}
              onClick={() => setActiveIndex(i)}
            >
              {s.sheetName}
            </button>
          ))}
        </div>
      )}

      <div className="plan-name-row">
        <label>
          Plan name
          <input
            value={planName}
            onChange={(e) =>
              setPlanNames((prev) => prev.map((n, i) => (i === activeIndex ? e.target.value : n)))
            }
          />
        </label>
        <span className="muted">from {parsed.proposal.fileName} · sheet "{activeSheet.sheetName}"</span>
      </div>

      <div className="summary-bar">
        <span>{summary.weeks} weeks detected</span>
        <span>{summary.trainingDays} training days included</span>
        <span>{summary.restDays} rest days included</span>
        <span>{summary.exercises} exercise rows</span>
      </div>

      <p className="muted">
        Review each week below. Uncheck anything that shouldn't be imported, fix labels, or promote a
        flagged block. Nothing is saved until you click "Confirm &amp; Import" at the bottom.
      </p>

      {contentWeeks.map((week) => (
        <WeekCard key={week.id} week={week} onChange={(next) => updateWeek(week.id, next)} onPromoteFlaggedBlock={promoteFlaggedBlock} />
      ))}

      {blankWeeks.length > 0 && (
        <p className="muted">
          Skipped {blankWeeks.length} blank divider{blankWeeks.length === 1 ? "" : "s"} with no data (
          {blankWeeks.map((w) => w.label).join(", ")}) — nothing to review, won't be imported.
        </p>
      )}

      {activeSheet.unassignedBlocks.length > 0 && (
        <section className="week-card">
          <h4>Outside any detected week (not imported)</h4>
          {activeSheet.unassignedBlocks.map((b) => (
            <div key={b.id} className="flagged-block">
              <div className="flagged-block__text">
                <strong>
                  rows {b.startRow}–{b.endRow}:
                </strong>{" "}
                {b.rawText.length > 160 ? `${b.rawText.slice(0, 160)}…` : b.rawText}
              </div>
              <div className="flagged-block__reason">{b.reason}</div>
            </div>
          ))}
        </section>
      )}

      {error && <p className="error">{error}</p>}

      <div className="confirmation-screen__footer">
        <button type="button" onClick={onCancel} disabled={importing}>
          Cancel
        </button>
        <button type="button" className="primary" onClick={handleConfirm} disabled={importing}>
          {importing ? "Importing…" : "Confirm & Import"}
        </button>
      </div>
    </div>
  );
}
