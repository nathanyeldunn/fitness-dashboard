import { useState } from "react";
import { AppearanceSettings } from "./AppearanceSettings";
import { BackupSettings } from "./BackupSettings";
import { TodaySectionsSettings } from "./TodaySectionsSettings";
import { WidgetSettings } from "./WidgetSettings";
import { GoalSettingsForm } from "./GoalSettingsForm";
import { TdeeSettings } from "./TdeeSettings";
import { TrainingMaxesSettings } from "./TrainingMaxesSettings";
import { IconChevronLeft, IconDumbbell, IconGoals, IconLink, IconMoon, IconTrends } from "./icons";

export type SettingsSection = "home" | "goals" | "trainingMaxes" | "tdee" | "backup" | "appearance" | "sections" | "widget";

const SECTION_TITLES: Record<Exclude<SettingsSection, "home">, string> = {
  goals: "Daily & Weekly Goals",
  trainingMaxes: "Training Maxes",
  tdee: "TDEE Settings",
  backup: "Backup & Restore",
  appearance: "Appearance",
  sections: "Today sections",
  widget: "Home Screen widget",
};

export interface SettingsViewProps {
  onBack: () => void;
  /** Section to open first (from the side menu). */
  initialSection?: SettingsSection;
}

export function SettingsView({ onBack, initialSection = "home" }: SettingsViewProps) {
  const [section, setSection] = useState<SettingsSection>(initialSection);

  return (
    <div className="settings-view">
      <div className="settings-view__header">
        <button
          type="button"
          className="page-header__menu-btn"
          aria-label="Back"
          onClick={() => (section === "home" || section === initialSection ? onBack() : setSection("home"))}
        >
          <IconChevronLeft width={20} height={20} />
        </button>
        <h2>{section === "home" ? "Settings" : SECTION_TITLES[section]}</h2>
      </div>

      {section === "home" && (
        <>
          <div className="settings-view__list">
            <button type="button" className="list-row" onClick={() => setSection("goals")}>
              <span className="list-row__l">
                <IconGoals width={17} height={17} />
                <span>Daily &amp; weekly goals</span>
              </span>
              <IconChevronLeft className="list-row__chev" width={15} height={15} />
            </button>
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
            <button type="button" className="list-row" onClick={() => setSection("sections")}>
              <span className="list-row__l">
                <IconGoals width={17} height={17} />
                <span>Today sections</span>
              </span>
              <IconChevronLeft className="list-row__chev" width={15} height={15} />
            </button>
            <button type="button" className="list-row" onClick={() => setSection("widget")}>
              <span className="list-row__l">
                <IconLink width={17} height={17} />
                <span>Home Screen widget</span>
              </span>
              <IconChevronLeft className="list-row__chev" width={15} height={15} />
            </button>
            <button type="button" className="list-row" onClick={() => setSection("appearance")}>
              <span className="list-row__l">
                <IconMoon width={17} height={17} />
                <span>Appearance</span>
              </span>
              <IconChevronLeft className="list-row__chev" width={15} height={15} />
            </button>
          </div>

          <p className="settings-view__section-label">Data</p>
          <div className="settings-view__list">
            <button type="button" className="list-row" onClick={() => setSection("backup")}>
              <span className="list-row__l">
                <IconLink width={17} height={17} />
                <span>Backup &amp; Restore</span>
              </span>
              <IconChevronLeft className="list-row__chev" width={15} height={15} />
            </button>
          </div>
        </>
      )}

      {section === "backup" && <BackupSettings />}

      {section === "appearance" && <AppearanceSettings />}

      {section === "sections" && <TodaySectionsSettings />}

      {section === "widget" && <WidgetSettings />}

      {section === "goals" && <GoalSettingsForm />}

      {section === "trainingMaxes" && <TrainingMaxesSettings />}

      {section === "tdee" && <TdeeSettings />}

    </div>
  );
}
