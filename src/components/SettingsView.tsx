import { useState } from "react";
import { FileUpload } from "./FileUpload";
import { ConfirmationScreen } from "./ConfirmationScreen";
import { ImportSummary } from "./ImportSummary";
import { ManageImportedPlans } from "./ManageImportedPlans";
import { SupplementManager } from "./SupplementManager";
import type { ParsedWorkbook } from "../lib/parser/parseFile";

type ImportScreen =
  | { name: "upload" }
  | { name: "reviewing"; parsed: ParsedWorkbook }
  | { name: "imported"; planId: string; planName: string };

type SettingsSection = "home" | "import" | "supplements";

interface SettingsViewProps {
  onBack: () => void;
}

// Stub: routing/navigation only for now (ROLLOUT-PLAN.md Phase 2). Training
// maxes and TDEE settings get added here in Phase 7 — the supplement list
// editor was relocated ahead of that in Phase 5 (out of DailyCheckIn) so the
// CRUD isn't left unreachable between the two phases.
export function SettingsView({ onBack }: SettingsViewProps) {
  const [section, setSection] = useState<SettingsSection>("home");
  const [importScreen, setImportScreen] = useState<ImportScreen>({ name: "upload" });

  return (
    <div className="settings-view">
      <div className="settings-view__header">
        <button
          type="button"
          className="settings-view__back"
          onClick={() => (section === "home" ? onBack() : setSection("home"))}
        >
          ‹ Back
        </button>
        <h2>{section === "home" ? "Settings" : section === "import" ? "Import a Plan" : "Manage Supplements"}</h2>
      </div>

      {section === "home" && (
        <div className="settings-view__list">
          <button type="button" className="settings-view__row" onClick={() => setSection("import")}>
            Import a Plan
          </button>
          <button type="button" className="settings-view__row" onClick={() => setSection("supplements")}>
            Manage supplement list
          </button>
        </div>
      )}

      {section === "import" && (
        <>
          {importScreen.name === "upload" && (
            <>
              <FileUpload onParsed={(parsed) => setImportScreen({ name: "reviewing", parsed })} />
              <ManageImportedPlans />
            </>
          )}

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

      {section === "supplements" && <SupplementManager />}
    </div>
  );
}
