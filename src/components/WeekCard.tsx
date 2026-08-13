import type { WeekProposal } from "../lib/parser/types";
import { DayCard } from "./DayCard";
import { FlaggedBlockCard } from "./FlaggedBlockCard";

interface Props {
  week: WeekProposal;
  onChange: (next: WeekProposal) => void;
  onPromoteFlaggedBlock: (weekId: string, blockId: string, kind: "training" | "rest") => void;
}

export function WeekCard({ week, onChange, onPromoteFlaggedBlock }: Props) {
  function updateDay(dayId: string, next: WeekProposal["days"][number]) {
    onChange({ ...week, days: week.days.map((d) => (d.id === dayId ? next : d)) });
  }

  return (
    <section className="week-card">
      <div className="week-card__header">
        <input
          className="week-card__label"
          value={week.label}
          onChange={(e) => onChange({ ...week, label: e.target.value })}
        />
        {!week.labelLooksLikeWeek && <span className="badge badge--warn">doesn't look like "Week N" — check it</span>}
        <span className="muted">rows {week.startRow}–{week.endRow}</span>
      </div>

      {week.description && (
        <input
          className="week-card__description"
          value={week.description}
          onChange={(e) => onChange({ ...week, description: e.target.value })}
        />
      )}

      <div className="week-card__days">
        {week.days.map((day) => (
          <DayCard key={day.id} day={day} onChange={(next) => updateDay(day.id, next)} />
        ))}
        {week.days.length === 0 && <p className="muted">No days detected in this block.</p>}
      </div>

      {week.flaggedBlocks.length > 0 && (
        <div className="week-card__flagged">
          <h4>Flagged for review</h4>
          {week.flaggedBlocks.map((block) => (
            <FlaggedBlockCard
              key={block.id}
              block={block}
              onPromote={(b, kind) => onPromoteFlaggedBlock(week.id, b.id, kind)}
            />
          ))}
        </div>
      )}
    </section>
  );
}
