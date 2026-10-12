import { MICRO_DEFS, type MicroKey } from "../lib/micronutrients";
import type { MicroRollupRow } from "../lib/db/micronutrientRollup";

const VITAMINS: MicroKey[] = [
  "vitaminARae", "vitaminC", "vitaminD", "vitaminE", "vitaminK", "thiamin", "riboflavin", "niacin",
  "vitaminB6", "folateDfe", "vitaminB12", "choline",
];
const MINERALS: MicroKey[] = ["calcium", "copper", "iron", "magnesium", "phosphorus", "potassium", "selenium", "sodium", "zinc"];

function fmt(n: number): string {
  if (n >= 100) return String(Math.round(n));
  if (n < 1) return String(Math.round(n * 100) / 100);
  return String(Math.round(n * 10) / 10);
}

interface RowProps {
  row: MicroRollupRow;
  entryCount: number;
}

function MicroRow({ row, entryCount }: RowProps) {
  const def = MICRO_DEFS.find((d) => d.key === row.key)!;
  const label = row.key === "folateDfe" ? "Folate (DFE)" : def.label;
  const target = row.target;
  const pct = row.percentOfTarget;
  const barPct = pct === null ? 0 : Math.min(100, Math.round(pct * 100));
  const over = row.ulExceeded || (row.key === "sodium" && !!target?.cdrr && row.total > target.cdrr);
  const partial = row.unknownCount > 0 && entryCount > 0;
  const noData = row.knownCount === 0 && row.supplementTotal === 0 && entryCount > 0;

  return (
    <div className="nutrition-summary__bar">
      <div className="goal-row">
        <span className="nutrition-summary__bar-label">{label}</span>
        <span className="val">
          {noData ? "no data" : fmt(row.total)}
          {target ? ` / ${fmt(target.target)}` : ""} {def.unit}
          {pct !== null && !noData ? ` · ${Math.round(pct * 100)}%` : ""}
        </span>
      </div>
      <div className="goal-card__bar">
        <div className="goal-card__bar-fill" style={{ width: `${barPct}%`, background: over ? "var(--danger)" : "var(--accent)" }} />
      </div>
      {(over || partial || row.supplementTotal > 0 || (target && (target.kind === "AI" || target.cdrr))) && (
        <span className="micro-list__note">
          {over && (
            <span className="micro-list__over">
              {row.key === "sodium" ? `Over the ${target!.cdrr} mg cap. ` : `Over the upper limit (${fmt(target!.ul!)} ${def.unit}). `}
            </span>
          )}
          {row.supplementTotal > 0 && `Includes ${fmt(row.supplementTotal)} ${def.unit} from supplements. `}
          {partial && `Data for ${row.knownCount} of ${entryCount} foods — actual intake may be higher. `}
          {target?.kind === "AI" && !target.cdrr && "Goal is an Adequate Intake (AI). "}
          {target?.cdrr && `Goal is an AI; stay under ${target.cdrr} mg. `}
        </span>
      )}
    </div>
  );
}

interface Props {
  rows: MicroRollupRow[];
  entryCount: number;
  hasProfile: boolean;
}

/** Day's micronutrient intake vs. DRI goals, grouped vitamins/minerals. Renders consumed-only when the TDEE profile (sex + birthday) isn't set. */
export function MicronutrientList({ rows, entryCount, hasProfile }: Props) {
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const group = (keys: MicroKey[]) => keys.map((k) => byKey.get(k)!).filter(Boolean);
  return (
    <div className="micro-list">
      {!hasProfile && (
        <span className="micro-list__note">Set your sex and birthday in the TDEE settings to see goals. Showing amounts only.</span>
      )}
      {entryCount === 0 && <span className="micro-list__note">Nothing logged for this day yet.</span>}
      <span className="micro-list__group">Vitamins</span>
      {group(VITAMINS).map((r) => (
        <MicroRow key={r.key} row={r} entryCount={entryCount} />
      ))}
      <span className="micro-list__group">Minerals</span>
      {group(MINERALS).map((r) => (
        <MicroRow key={r.key} row={r} entryCount={entryCount} />
      ))}
      <span className="micro-list__note">
        Amounts come from USDA-sourced foods, recipes with micronutrient data, and supplements you\u2019ve added nutrients to. Anything without data counts as unknown, not zero.
      </span>
    </div>
  );
}
