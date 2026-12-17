import { useEffect, useState } from "react";
import { todayISO } from "../../lib/dateUtils";
import { computeMicronutrientRollup, getDriProfile, type MicroRollupRow } from "../../lib/db/micronutrientRollup";
import { getGoalSettings } from "../../lib/db/goals";
import { getLogEntriesForDate } from "../../lib/db/nutrition";
import { getSupplementLogEntriesForDate } from "../../lib/db/supplements";
import { gapTier, microLabel, type GapTier } from "../../lib/micronutrientGaps";
import { MICRO_DEFS, type MicroKey } from "../../lib/micronutrients";
import { Sheet } from "../Sheet";
import { TdeeSettings } from "../TdeeSettings";
import { DateStepper } from "./DateStepper";
import { useEmbeddedDate } from "./embedded";
import { ExpandedShell } from "./ExpandedShell";

const VITAMINS: MicroKey[] = [
  "vitaminARae", "vitaminC", "vitaminD", "vitaminE", "vitaminK", "thiamin", "riboflavin", "niacin",
  "vitaminB6", "folateDfe", "vitaminB12", "choline",
];
const MINERALS: MicroKey[] = ["calcium", "copper", "iron", "magnesium", "phosphorus", "potassium", "selenium", "sodium", "zinc"];

const TIER_COLOR: Record<GapTier, string> = {
  met: "var(--success)",
  near: "var(--caution)",
  low: "var(--warning)",
  "very-low": "var(--danger)",
};

function fmt(n: number): string {
  if (n >= 100) return Math.round(n).toLocaleString();
  if (n < 1) return String(Math.round(n * 100) / 100);
  return String(Math.round(n * 10) / 10);
}

interface Loaded {
  rows: MicroRollupRow[];
  entryCount: number;
  supplementCount: number;
  hasProfile: boolean;
  sex: string | null;
  age: number | null;
  smoker: boolean;
}

function MicroRow({ row, entryCount }: { row: MicroRollupRow; entryCount: number }) {
  const def = MICRO_DEFS.find((d) => d.key === row.key)!;
  const label = row.key === "folateDfe" ? "Folate (DFE)" : microLabel(row.key);
  const target = row.target;
  const pct = row.percentOfTarget;
  const partial = row.unknownCount > 0 && entryCount > 0;
  const noData = row.knownCount === 0 && row.supplementTotal === 0 && entryCount > 0;
  const over = row.ulExceeded || (row.key === "sodium" && !!target?.cdrr && row.total > target.cdrr);
  const sodium = row.key === "sodium";
  const color = over ? "var(--danger)" : sodium ? "var(--text-muted)" : pct === null ? "var(--accent)" : TIER_COLOR[gapTier(pct)];
  const barPct = pct === null ? 0 : Math.min(100, Math.round(pct * 100));
  return (
    <div className="mne__row">
      <div className="expanded__row">
        <span>{label}</span>
        <span className="muted">
          {noData ? "no data" : fmt(row.total)}
          {target ? ` / ${fmt(target.target)}` : ""} {def.unit}
          {pct !== null && !noData ? ` · ${Math.round(pct * 100)}%${partial ? "*" : ""}` : ""}
        </span>
      </div>
      <div className="pw__bar">
        <i style={{ width: `${barPct}%`, background: color }} />
      </div>
      {(over || partial || row.supplementTotal > 0 || (target && (target.kind === "AI" || target.cdrr))) && (
        <span className="muted mne__note">
          {over && <span style={{ color: "var(--danger)" }}>{sodium ? `Over the ${target!.cdrr} mg cap. ` : `Over the upper limit (${fmt(target!.ul!)} ${def.unit}). `}</span>}
          {row.supplementTotal > 0 && `Includes ${fmt(row.supplementTotal)} ${def.unit} from supplements. `}
          {partial && `Data for ${row.knownCount} of ${entryCount} foods, actual intake may be higher. `}
          {target?.kind === "AI" && !target.cdrr && "Goal is an Adequate Intake (AI). "}
          {target?.cdrr && `Goal is an AI; stay under ${target.cdrr} mg. `}
        </span>
      )}
    </div>
  );
}

/** Expanded view of the Micronutrients widget: every vitamin and mineral against its daily target for any day. */
export function MicronutrientsExpanded({ onBack }: { onBack: () => void }) {
  const embeddedDate = useEmbeddedDate();
  const [date, setDate] = useState(embeddedDate ?? todayISO());
  const [data, setData] = useState<Loaded | null>(null);
  const [version, setVersion] = useState(0);
  const [profileOpen, setProfileOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [entries, supps, profile, goals] = await Promise.all([
        getLogEntriesForDate(date),
        getSupplementLogEntriesForDate(date),
        getDriProfile(date),
        getGoalSettings(),
      ]);
      if (cancelled) return;
      setData({
        rows: computeMicronutrientRollup(entries, profile, supps),
        entryCount: entries.length,
        supplementCount: supps.length,
        hasProfile: !!profile,
        sex: goals.tdeeSex ?? null,
        age: profile?.ageYears ?? null,
        smoker: goals.smoker,
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [date, version]);

  const byKey = new Map((data?.rows ?? []).map((r) => [r.key, r]));
  const group = (keys: MicroKey[]) => keys.map((k) => byKey.get(k)).filter((r): r is MicroRollupRow => !!r);

  const withTarget = (data?.rows ?? []).filter((r) => r.target && r.percentOfTarget !== null && r.key !== "sodium");
  const below = withTarget.filter((r) => (r.percentOfTarget ?? 1) < 1);
  const lowest = withTarget
    .filter((r) => r.knownCount > 0 || r.supplementTotal > 0)
    .sort((a, b) => (a.percentOfTarget ?? 0) - (b.percentOfTarget ?? 0))[0];
  const anyPartial = (data?.rows ?? []).some((r) => r.unknownCount > 0) && (data?.entryCount ?? 0) > 0;
  const hasData = !!data && data.entryCount + data.supplementCount > 0;

  return (
    <ExpandedShell title="Micronutrients" onBack={onBack}>
      <div className="expanded__body">
        <DateStepper date={date} onChange={setDate} />

        {data && (
          <>
            {data.hasProfile && hasData && (
              <section className="expanded__card">
                <div className="wte__big">
                  {below.length} <span className="muted" style={{ fontSize: 14, fontWeight: 400 }}>below target</span>
                </div>
                <span className="muted">
                  {below.length === 0 || !lowest
                    ? "All targets met"
                    : `Lowest: ${microLabel(lowest.key).toLowerCase()} · ${Math.round((lowest.percentOfTarget ?? 0) * 100)}%`}
                  {anyPartial ? " · * some foods have no data" : ""}
                </span>
              </section>
            )}

            {!data.hasProfile && (
              <section className="expanded__card">
                <span className="muted">Set your sex and birthday to see targets. Showing amounts only.</span>
              </section>
            )}
            {!hasData && (
              <section className="expanded__card">
                <span className="muted">Nothing logged for this day yet.</span>
              </section>
            )}

            <section className="expanded__card">
              <span className="mne__group">Vitamins</span>
              {group(VITAMINS).map((r) => (
                <MicroRow key={r.key} row={r} entryCount={data.entryCount} />
              ))}
              <span className="mne__group">Minerals</span>
              {group(MINERALS).map((r) => (
                <MicroRow key={r.key} row={r} entryCount={data.entryCount} />
              ))}
              <span className="muted mne__note">
                Amounts come from USDA-sourced foods, recipes with micronutrient data, and supplements you've added nutrients to. Anything without data counts as unknown, not zero.
              </span>
            </section>

            <section className="expanded__card">
              <button type="button" className="expanded__row expanded__linkrow" onClick={() => setProfileOpen(true)}>
                <span>Your profile</span>
                <span className="muted">
                  {data.hasProfile ? `${data.sex === "female" ? "Female" : data.sex === "male" ? "Male" : data.sex ?? ""} · ${data.age}` : "Not set"} · Edit ›
                </span>
              </button>
              {data.hasProfile && (
                <div className="expanded__row">
                  <span>Smoker</span>
                  <span className="muted">{data.smoker ? "Yes" : "No"}</span>
                </div>
              )}
            </section>
          </>
        )}
      </div>

      {profileOpen && (
        <Sheet
          onClose={() => {
            setProfileOpen(false);
            setVersion((v) => v + 1);
          }}
        >
          <div className="progressive-overload-sheet__header">
            <h2>Profile</h2>
            <button
              type="button"
              className="link-button"
              onClick={() => {
                setProfileOpen(false);
                setVersion((v) => v + 1);
              }}
            >
              Done
            </button>
          </div>
          <TdeeSettings />
        </Sheet>
      )}
    </ExpandedShell>
  );
}
