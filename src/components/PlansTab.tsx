import { useState } from "react";
import { CustomPlanBuilder } from "./CustomPlanBuilder";
import { ConfirmationScreen } from "./ConfirmationScreen";
import { FileUpload } from "./FileUpload";
import { ImportSummary } from "./ImportSummary";
import { ManageImportedPlans } from "./ManageImportedPlans";
import { ManageRestDays } from "./ManageRestDays";
import { PlanSequenceSettings } from "./PlanSequenceSettings";
import type { ParsedWorkbook } from "../lib/parser/parseFile";

type ImportScreen =
  | { name: "upload" }
  | { name: "reviewing"; parsed: ParsedWorkbook }
  | { name: "imported"; planId: string; planName: string };

type PlansSection = "import" | "sequence" | "restDays" | "custom";

const SECTIONS: { key: PlansSection; label: string }[] = [
  { key: "import", label: "Import" },
  { key: "sequence", label: "Sequence" },
  { key: "restDays", label: "Rest days" },
  { key: "custom", label: "Custom plan" },
];

/** Plans sub-tab of Workouts: every plan (imported now, custom later) plus plan-level tools behind pill buttons. */
export function PlansTab() {
  // null = just the plan list; tapping the active pill again returns there.
  const [section, setSection] = useState<PlansSection | null>(null);
  const [importScreen, setImportScreen] = useState<ImportScreen>({ name: "upload" });
  // Bumped when returning to the list so it reloads after imports/reorders.
  const [listKey, setListKey] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);

  function toggle(key: PlansSection) {
    if (section === key) setListKey((k) => k + 1);
    setNotice(null);
    setSection(section === key ? null : key);
  }

  return (
    <div className="plans-tab">
      <div className="history-view__filters" role="group" aria-label="Plan tools">
        {SECTIONS.map((t) => (
          <button key={t.key} type="button" className="btn-toggle btn-toggle--sm" aria-pressed={section === t.key} onClick={() => toggle(t.key)}>
            {t.label}
          </button>
        ))}
      </div>

      {notice && <p className="muted">{notice}</p>}

      {section === null && <ManageImportedPlans key={listKey} />}

      {section === "import" && (
        <>
          {importScreen.name === "upload" && <FileUpload onParsed={(parsed) => setImportScreen({ name: "reviewing", parsed })} />}

          {importScreen.name === "reviewing" && (
            <ConfirmationScreen
              parsed={importScreen.parsed}
              onCancel={() => setImportScreen({ name: "upload" })}
              onImported={(planId, planName) => setImportScreen({ name: "imported", planId, planName })}
            />
          )}

          {importScreen.name === "imported" && (
            <ImportSummary
              planId={importScreen.planId}
              planName={importScreen.planName}
              onUploadAnother={() => setImportScreen({ name: "upload" })}
            />
          )}
        </>
      )}

      {section === "sequence" && <PlanSequenceSettings />}

      {section === "restDays" && <ManageRestDays />}

      {section === "custom" && (
        <CustomPlanBuilder
          onSaved={(name) => {
            setNotice(`Saved “${name}”. Schedule it from the plan list.`);
            setSection(null);
            setListKey((k) => k + 1);
          }}
        />
      )}
    </div>
  );
}
