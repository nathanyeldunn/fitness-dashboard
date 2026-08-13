import type { FlaggedBlock } from "../lib/parser/types";

interface Props {
  block: FlaggedBlock;
  onPromote: (block: FlaggedBlock, kind: "training" | "rest") => void;
}

export function FlaggedBlockCard({ block, onPromote }: Props) {
  return (
    <div className="flagged-block">
      <div className="flagged-block__text">
        <strong>
          rows {block.startRow}–{block.endRow}:
        </strong>{" "}
        {block.rawText.length > 160 ? `${block.rawText.slice(0, 160)}…` : block.rawText}
      </div>
      <div className="flagged-block__reason">{block.reason}</div>
      <div className="flagged-block__actions">
        <span className="muted">Ignored by default.</span>
        <button type="button" onClick={() => onPromote(block, "rest")}>
          Mark as rest day
        </button>
        <button type="button" onClick={() => onPromote(block, "training")}>
          Mark as training day
        </button>
      </div>
    </div>
  );
}
