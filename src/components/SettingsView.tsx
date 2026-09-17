import { useState } from "react";
import { FileUpload } from "./FileUpload";
import { ConfirmationScreen } from "./ConfirmationScreen";
import { ImportSummary } from "./ImportSummary";
import { ManageImportedPlans } from "./ManageImportedPlans";
import { ManageRestDays } from "./ManageRestDays";
import { PlanSequenceSettings } from "./PlanSequenceSettings";
import { SupplementManager } from "./SupplementManager";
import { TdeeSettings } from "./TdeeSettings";
import { TrainingMaxesSettings } from "./TrainingMaxesSettings";
import type { ParsedWorkbook } from "../lib/parser/parseFile";
import {
  IconCalendarTab,
  IconCapsule,
  IconChevronLeft,
  IconDumbbell,
  IconLink,
  IconMoon,
  IconReorder,
  IconTrends,
} from "./icons";

type ImportScreen =
  | { name: "upload" }
  | { name: "reviewing"; parsed: ParsedWorkbook }
  | { name: "imported"; planId: string; planName: string };

type SettingsSection =
  | "home"
  | "import"
  | "managePlans"
  | "supplements"
  | "trainingMaxes"
  | "tdee"
  | "restDays"
  | "planSequence";

const SECTION_TITLES: Record<Exclude<SettingsSection, "home">, string> = {
  import: "Import a Plan",
  managePlans: "Manage Imported Plans",
  supplements: "Manage Supplements",
  trainingMaxes: "Training Maxes",
  tdee: "TDEE Settings",
  restDays: "Manage Rest Days",
  planSequence: "Plan Sequence",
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
          className="page-header__menu-btn"
          aria-label="Back"
          onClick={() => (section === "home" ? onBack() : setSection("home"))}
        >
          <IconChevronLeft width={20} height={20} />
        </button>
        <h2>{section === "home" ? "Settings" : SECTION_TITLES[section]}</h2>
      </div>

      {section === "home" && (
        <>
          <div className="settings-view__list">
            <button type="button" className="list-row" onClick={() => setSection("trainingMaxes")}>
              <span className="list-row__l">
                <IconDumbbell width={17} height={17} />
                <span>Training maxes</span>
              </span>
              <IconChevronLeft className="list-row__chev" width={15} height={15} />
            </button>
            <button type="button" className="list-row" onClick={() => setSection("tdee")}>
              <span className="list-row__l">
                <IconTrends width={17} height={17} />
                <span>TDEE settings</span>
              </span>
              <IconChevronLeft className="list-row__chev" width={15} height={15} />
            </button>
            <button type="button" className="list-row" onClick={() => setSection("supplements")}>
              <span className="list-row__l">
                <IconCapsule width={17} height={17} />
                <span>Manage supplement list</span>
              </span>
              <IconChevronLeft className="list-row__chev" width={15} height={15} />
            </button>
            <button type="button" className="list-row" onClick={() => setSection("restDays")}>
              <span className="list-row__l">
                <IconMoon width={17} height={17} />
                <span>Manage Rest Days</span>
              </span>
              <IconChevronLeft className="list-row__chev" width={15} height={15} />
            </button>
          </div>

          <p className="settings-view__section-label">Plans</p>
          <div className="settings-view__list">
            <button type="button" className="list-row" onClick={() => setSection("import")}>
              <span className="list-row__l">
                <IconLink width={17} height={17} />
                <span>Import a Plan</span>
              </span>
              <IconChevronLeft className="list-row__chev" width={15} height={15} />
            </button>
            <button type="button" className="list-row" onClick={() => setSection("managePlans")}>
              <span className="list-row__l">
                <IconCalendarTab width={17} height={17} />
                <span>Manage Imported Plans</span>
              </span>
              <IconChevronLeft className="list-row__chev" width={15} height={15} />
            </button>
            <button type="button" className="list-row" onClick={() => setSection("planSequence")}>
              <span className="list-row__l">
                <IconReorder width={17} height={17} />
                <span>Plan Sequence</span>
              </span>
              <IconChevronLeft className="list-row__chev" width={15} height={15} />
            </button>
          </div>
        </>
      )}

      {section === "trainingMaxes" && <TrainingMaxesSettings />}

      {section === "tdee" && <TdeeSettings />}

      {section === "restDays" && <ManageRestDays />}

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

      {section === "managePlans" && <ManageImportedPlans />}

      {section === "planSequence" && <PlanSequenceSettings />}

      {section === "supplements" && <SupplementManager />}
    </div>
  );
}
