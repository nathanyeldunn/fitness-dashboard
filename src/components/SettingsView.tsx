import { useState } from "react";
import { FileUpload } from "./FileUpload";
import { ConfirmationScreen } from "./ConfirmationScreen";
import { ImportSummary } from "./ImportSummary";
import { ManageImportedPlans } from "./ManageImportedPlans";
import { SupplementManager } from "./SupplementManager";
import { TdeeSettings } from "./TdeeSettings";
import { TrainingMaxesSettings } from "./TrainingMaxesSettings";
import type { ParsedWorkbook } from "../lib/parser/parseFile";

type ImportScreen =
  | { name: "upload" }
  | { name: "reviewing"; parsed: ParsedWorkbook }
  | { name: "imported"; planId: string; planName: string };

type SettingsSection = "home" | "import" | "supplements" | "trainingMaxes" | "tdee";

const SECTION_TITLES: Record<Exclude<SettingsSection, "home">, string> = {
  import: "Import a Plan",
  supplements: "Manage Supplements",
  trainingMaxes: "Training Maxes",
  tdee: "TDEE Settings",
};

export interface SettingsViewProps {
  onBack: () => void;
}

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
        <h2>{section === "home" ? "Settings" : SECTION_TITLES[section]}</h2>
      </div>

      {section === "home" && (
        <div className="settings-view__list">
          <button type="button" className="settings-view__row" onClick={() => setSection("trainingMaxes")}>
            Training maxes
          </button>
          <button type="button" className="settings-view__row" onClick={() => setSection("tdee")}>
            TDEE settings
          </button>
          <button type="button" className="settings-view__row" onClick={() => setSection("import")}>
            Import a Plan
          </button>
          <button type="button" className="settings-view__row" onClick={() => setSection("supplements")}>
            Manage supplement list
          </button>
        </div>
      )}

      {section === "trainingMaxes" && <TrainingMaxesSettings />}

      {section === "tdee" && <TdeeSettings />}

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
