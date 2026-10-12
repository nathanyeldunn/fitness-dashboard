import { useState } from "react";
import { MANUAL_MICRO_DEFS, VITAMIN_D_IU_PER_MCG, type MicroAmounts, type MicroKey } from "../lib/micronutrients";

interface Props {
  value: MicroAmounts;
  onChange: (next: MicroAmounts) => void;
}

function toDraft(value: MicroAmounts): Record<string, string> {
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, String(v)]));
}

/**
 * Editable list of nutrient amounts in each nutrient's DRI unit — used for what
 * one supplement dose contains and for a manual recipe ingredient's label values.
 * Vitamin D can be typed in IU (bottle labels) and is stored as mcg.
 */
export function MicroAmountsEditor({ value, onChange }: Props) {
  const [drafts, setDrafts] = useState<Record<string, string>>(() => toDraft(value));
  const [vitaminDInIu, setVitaminDInIu] = useState(false);
  const [adding, setAdding] = useState<MicroKey | "">("");
  const [addingAmount, setAddingAmount] = useState("");

  const keys = Object.keys(drafts) as MicroKey[];
  const addingDef = MANUAL_MICRO_DEFS.find((d) => d.key === adding);
  const available = MANUAL_MICRO_DEFS.filter((d) => !(d.key in drafts));

  // The nutrient being added counts toward the parent's value as soon as it has a
  // valid amount, so pressing the form's Save without first pressing this row's
  // own "Add" doesn't silently drop it.
  function emit(nextDrafts: Record<string, string>, iu: boolean, pendingKey: MicroKey | "", pendingAmount: string) {
    const all = pendingKey ? { ...nextDrafts, [pendingKey]: pendingAmount } : nextDrafts;
    const out: MicroAmounts = {};
    for (const [k, raw] of Object.entries(all)) {
      const n = parseFloat(raw);
      if (!Number.isFinite(n) || n < 0) continue;
      out[k as MicroKey] = k === "vitaminD" && iu ? n / VITAMIN_D_IU_PER_MCG : n;
    }
    onChange(out);
  }

  function commit(nextDrafts: Record<string, string>, iu = vitaminDInIu) {
    setDrafts(nextDrafts);
    emit(nextDrafts, iu, adding, addingAmount);
  }

  function handleAdd() {
    if (!adding) return;
    const next = { ...drafts, [adding]: addingAmount };
    setDrafts(next);
    setAdding("");
    setAddingAmount("");
    emit(next, vitaminDInIu, "", "");
  }

  function handlePendingKey(key: MicroKey | "") {
    setAdding(key);
    emit(drafts, vitaminDInIu, key, addingAmount);
  }

  function handlePendingAmount(amount: string) {
    setAddingAmount(amount);
    emit(drafts, vitaminDInIu, adding, amount);
  }

  function handleRemove(key: string) {
    const next = { ...drafts };
    delete next[key];
    commit(next);
  }

  function convertD(raw: string | undefined, toIu: boolean): string {
    const n = parseFloat(raw ?? "");
    if (!Number.isFinite(n)) return raw ?? "";
    // Convert what's already typed so the stored mcg amount doesn't change.
    return String(Math.round((toIu ? n * VITAMIN_D_IU_PER_MCG : n / VITAMIN_D_IU_PER_MCG) * 100) / 100);
  }

  function handleUnitToggle(toIu: boolean) {
    const nextDrafts = "vitaminD" in drafts ? { ...drafts, vitaminD: convertD(drafts.vitaminD, toIu) } : drafts;
    const nextAmount = adding === "vitaminD" ? convertD(addingAmount, toIu) : addingAmount;
    setVitaminDInIu(toIu);
    setDrafts(nextDrafts);
    setAddingAmount(nextAmount);
    emit(nextDrafts, toIu, adding, nextAmount);
  }

  return (
    <div className="micro-editor">
      {keys.map((key) => {
        const def = MANUAL_MICRO_DEFS.find((d) => d.key === key);
        if (!def) return null;
        const isD = key === "vitaminD";
        return (
          <div key={key} className="micro-editor__row">
            <span className="micro-editor__label">{key === "folateDfe" ? "Folate (DFE)" : def.label}</span>
            <input
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              value={drafts[key]}
              onChange={(e) => commit({ ...drafts, [key]: e.target.value })}
              placeholder="Amount"
              aria-label={`${def.label} amount`}
            />
            {isD ? (
              <select value={vitaminDInIu ? "IU" : "mcg"} onChange={(e) => handleUnitToggle(e.target.value === "IU")} aria-label="Vitamin D unit">
                <option value="mcg">mcg</option>
                <option value="IU">IU</option>
              </select>
            ) : (
              <span className="micro-editor__unit">{def.unit}</span>
            )}
            <button type="button" className="link-button" onClick={() => handleRemove(key)}>
              Remove
            </button>
          </div>
        );
      })}
      <div className="micro-editor__add">
        <select value={adding} onChange={(e) => handlePendingKey(e.target.value as MicroKey | "")} aria-label="Nutrient to add">
          <option value="">Add a nutrient…</option>
          {available.map((d) => (
            <option key={d.key} value={d.key}>
              {d.key === "folateDfe" ? "Folate (DFE)" : d.label} ({d.unit})
            </option>
          ))}
        </select>
        <input
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          value={addingAmount}
          onChange={(e) => handlePendingAmount(e.target.value)}
          placeholder="Amount"
          disabled={!adding}
          aria-label="Amount of nutrient to add"
        />
        {adding === "vitaminD" ? (
          <select value={vitaminDInIu ? "IU" : "mcg"} onChange={(e) => handleUnitToggle(e.target.value === "IU")} aria-label="Vitamin D unit">
            <option value="mcg">mcg</option>
            <option value="IU">IU</option>
          </select>
        ) : (
          <span className="micro-editor__unit">{addingDef?.unit ?? ""}</span>
        )}
        <button type="button" onClick={handleAdd} disabled={!adding}>
          Add
        </button>
      </div>
    </div>
  );
}
