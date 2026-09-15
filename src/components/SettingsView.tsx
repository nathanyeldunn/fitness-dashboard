import { useState } from "react";
import { FileUpload } from "./FileUpload";
import { ConfirmationScreen } from "./ConfirmationScreen";
import { ImportSummary } from "./ImportSummary";
import { ManageImportedPlans } from "./ManageImportedPlans";
import type { ParsedWorkbook } from "../lib/parser/parseFile";

type ImportScreen =
  | { name: "upload" }
  | { name: "reviewing"; parsed: ParsedWorkbook }
  | { name: "imported"; planId: string; planName: string };

type SettingsSection = "home" | "import";

interface SettingsViewProps {
  onBack: () => void;
}

// Stub: routing/navigation only for now (ROLLOUT-PLAN.md Phase 2). Training
// maxes, TDEE settings, and the supplement list editor get added here in
// Phase 7 — this phase only relocates the existing Import a Plan flow.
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
        <h2>Settings</h2>
      </div>

      {section === "home" && (
        <div className="settings-view__list">
          <button type="button" className="settings-view__row" onClick={() => setSection("import")}>
            Import a Plan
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
    </div>
  );
}
