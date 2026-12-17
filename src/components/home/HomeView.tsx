import { useRef, useState } from "react";
import { LogWorkoutSheet } from "../LogWorkoutSheet";
import { todayISO } from "../../lib/dateUtils";
import { LogFoodScreen } from "./LogFoodScreen";
import { WeeklyTrainingExpanded } from "./WeeklyTrainingExpanded";
import { SupplementsExpanded } from "./SupplementsExpanded";
import { MicronutrientsExpanded } from "./MicronutrientsExpanded";
import { BodyweightExpanded } from "./BodyweightExpanded";
import { ClubExpanded } from "./ClubExpanded";
import { OneRepMaxExpanded } from "./OneRepMaxExpanded";
import { StrengthScoreExpanded } from "./StrengthScoreExpanded";
import { BodyMapExpanded } from "./BodyMapExpanded";
import { WeeklyVolumeExpanded } from "./WeeklyVolumeExpanded";
import { StreakExpanded } from "./StreakExpanded";
import { TrendsExpanded } from "./TrendsExpanded";
import { WaterExpanded } from "./WaterExpanded";
import { RecoveryExpanded } from "./RecoveryExpanded";
import { DailyStatusExpanded } from "./DailyStatusExpanded";
import { ProteinExpanded } from "./ProteinExpanded";
import { CalendarExpanded } from "./CalendarExpanded";
import { TodayWorkoutExpanded } from "./TodayWorkoutExpanded";
import type { HomePageId } from "./pages";
import { TodayScreen } from "../../timeline/TodayScreen";
import { TrainingScreen } from "../../training/TrainingScreen";
import { NutritionScreen } from "../../nutrition/NutritionScreen";
import { nutritionView } from "../../nutrition/view";
import type { WorkoutsTab } from "../WorkoutsView";
import { AppHeader } from "../../shell/AppHeader";
import { SECTIONS } from "../../shell/nav";
import { WidgetPage } from "./WidgetPage";
import type { HomeRoute } from "./types";
import "./home.css";

interface Props {
  onNavigate: (route: HomeRoute) => void;
  onOpenPlanDay: (dayId: string) => void;
  onBuildFromScratch: (date: string) => void;
  onOpenWorkout: (entry: { dayId: string | null; customWorkoutId: string | null }) => void;
  /** Which widget's expanded view is open (lives in App so it survives full-screen detours). */
  expanded: string | null;
  onExpandedChange: (id: string | null) => void;
  /** The active tab's widget page. */
  page: HomePageId;
  onOpenMenu: () => void;
  onOpenCalendar: () => void;
  onOpenNutrition: () => void;
  onUseTemplate: () => void;
  onOpenLibrary: (tab: WorkoutsTab) => void;
  /** True while a full-screen logger is open, so the timeline reloads its loggers on return. */
  suspended: boolean;
}

export function HomeView({ onNavigate, onOpenPlanDay, onBuildFromScratch, onOpenWorkout, expanded, onExpandedChange: setExpanded, page, onOpenMenu, onOpenCalendar, onUseTemplate, onOpenLibrary, onOpenNutrition, suspended }: Props) {
  const [nutritionOpen, setNutritionOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  /** Date the Recovery view opens on (set when opened from a Calendar day). */
  const [recoveryDate, setRecoveryDate] = useState<string | undefined>(undefined);
  /** Date the food log and Daily status open on (set from the timeline). */
  const [foodDate, setFoodDate] = useState<string | undefined>(undefined);
  const [statusDate, setStatusDate] = useState<string | undefined>(undefined);
  const [logDate, setLogDate] = useState<string | undefined>(undefined);
  /** Bumped when a sheet that can change data closes, so widgets refetch. */
  const [dataVersion, setDataVersion] = useState(0);
  /** View a detail view was opened from, so Back returns there (one level). */
  const originRef = useRef<string | null>(null);

  /** Opening a view from inside another remembers the origin; closing returns to it. */
  function onExpandedChange(id: string | null) {
    const origin = originRef.current;
    if (id === null) {
      originRef.current = null;
      setExpanded(origin);
    } else if (id === origin) {
      originRef.current = null;
      setExpanded(id);
    } else {
      originRef.current = expanded !== null && expanded !== id ? expanded : null;
      setExpanded(id);
    }
  }

  function navigate(route: HomeRoute) {
    if (route === "expand-today-workout") onExpandedChange("today-workout");
    else if (route === "expand-calendar") onExpandedChange("calendar");
    else if (route === "expand-protein") onExpandedChange("protein");
    else if (route === "expand-water") onExpandedChange("water");
    else if (route === "expand-recovery") onExpandedChange("recovery");
    else if (route === "expand-daily-status") onExpandedChange("daily-status");
    else if (route === "expand-strength-score") onExpandedChange("strength-score");
    else if (route === "expand-body-map") onExpandedChange("body-map");
    else if (route === "expand-weekly-volume") onExpandedChange("weekly-volume");
    else if (route === "expand-streak") onExpandedChange("streak");
    else if (route === "expand-trends") onExpandedChange("trends");
    else if (route === "expand-one-rep-max") onExpandedChange("one-rep-max");
    else if (route === "expand-club") onExpandedChange("club");
    else if (route === "expand-bodyweight") onExpandedChange("bodyweight");
    else if (route === "expand-micronutrients") onExpandedChange("micronutrients");
    else if (route === "expand-supplements") onExpandedChange("supplements");
    else if (route === "expand-weekly-training") onExpandedChange("weekly-training");
    else if (route === "log-food") setNutritionOpen(true);
    else if (route === "log-workout") setLogOpen(true);
    else onNavigate(route);
  }

  if (expanded === "today-workout") {
    return (
      <div className="home-view">
        <TodayWorkoutExpanded
          onBack={() => {
            onExpandedChange(null);
            setDataVersion((v) => v + 1);
          }}
          onOpenPlanDay={onOpenPlanDay}
          onBuildFromScratch={onBuildFromScratch}
          onUseTemplate={() => {
            onExpandedChange(null);
            onNavigate("workouts");
          }}
        />
      </div>
    );
  }

  if (expanded === "calendar") {
    return (
      <div className="home-view">
        <CalendarExpanded
          onBack={() => {
            onExpandedChange(null);
            setDataVersion((v) => v + 1);
          }}
          onOpenWorkout={onOpenWorkout}
          onOpenRecovery={(d) => {
            setRecoveryDate(d);
            onExpandedChange("recovery");
          }}
        />
      </div>
    );
  }

  if (expanded === "protein") {
    return (
      <div className="home-view">
        <ProteinExpanded
          onBack={() => {
            onExpandedChange(null);
            setDataVersion((v) => v + 1);
          }}
        />
      </div>
    );
  }

  if (expanded === "weekly-training") {
    return (
      <div className="home-view">
        <WeeklyTrainingExpanded
          onBack={() => {
            onExpandedChange(null);
            setDataVersion((v) => v + 1);
          }}
          onOpenWorkout={onOpenWorkout}
        />
      </div>
    );
  }

  if (expanded === "supplements") {
    return (
      <div className="home-view">
        <SupplementsExpanded
          onBack={() => {
            onExpandedChange(null);
            setDataVersion((v) => v + 1);
          }}
        />
      </div>
    );
  }

  if (expanded === "micronutrients") {
    return (
      <div className="home-view">
        <MicronutrientsExpanded
          onBack={() => {
            onExpandedChange(null);
            setDataVersion((v) => v + 1);
          }}
        />
      </div>
    );
  }

  if (expanded === "bodyweight") {
    return (
      <div className="home-view">
        <BodyweightExpanded
          onBack={() => {
            onExpandedChange(null);
            setDataVersion((v) => v + 1);
          }}
        />
      </div>
    );
  }

  if (expanded === "club") {
    return (
      <div className="home-view">
        <ClubExpanded
          onBack={() => {
            onExpandedChange(null);
            setDataVersion((v) => v + 1);
          }}
        />
      </div>
    );
  }

  if (nutritionOpen) {
    return (
      <div className="home-view">
        <LogFoodScreen
          date={foodDate ?? todayISO()}
          backLabel={foodDate ? "Today" : "Home"}
          onBack={() => {
            setNutritionOpen(false);
            setFoodDate(undefined);
            setDataVersion((v) => v + 1);
          }}
        />
      </div>
    );
  }

  if (expanded === "one-rep-max") {
    return (
      <div className="home-view">
        <OneRepMaxExpanded
          onBack={() => {
            onExpandedChange(null);
            setDataVersion((v) => v + 1);
          }}
        />
      </div>
    );
  }

  if (expanded === "strength-score") {
    return (
      <div className="home-view">
        <StrengthScoreExpanded
          onBack={() => {
            onExpandedChange(null);
            setDataVersion((v) => v + 1);
          }}
          onOpenBodyweight={() => onExpandedChange("bodyweight")}
        />
      </div>
    );
  }

  if (expanded === "trends") {
    return (
      <div className="home-view">
        <TrendsExpanded
          onBack={() => {
            onExpandedChange(null);
            setDataVersion((v) => v + 1);
          }}
        />
      </div>
    );
  }

  if (expanded === "streak") {
    return (
      <div className="home-view">
        <StreakExpanded
          onBack={() => {
            onExpandedChange(null);
            setDataVersion((v) => v + 1);
          }}
        />
      </div>
    );
  }

  if (expanded === "weekly-volume") {
    return (
      <div className="home-view">
        <WeeklyVolumeExpanded
          onBack={() => {
            onExpandedChange(null);
            setDataVersion((v) => v + 1);
          }}
        />
      </div>
    );
  }

  if (expanded === "body-map") {
    return (
      <div className="home-view">
        <BodyMapExpanded
          onBack={() => {
            onExpandedChange(null);
            setDataVersion((v) => v + 1);
          }}
        />
      </div>
    );
  }

  if (expanded === "daily-status") {
    return (
      <div className="home-view">
        <DailyStatusExpanded
          initialDate={statusDate}
          onBack={() => {
            setStatusDate(undefined);
            onExpandedChange(null);
            setDataVersion((v) => v + 1);
          }}
          onOpen={(id) => onExpandedChange(id)}
        />
      </div>
    );
  }

  if (expanded === "recovery") {
    return (
      <div className="home-view">
        <RecoveryExpanded
          initialDate={recoveryDate}
          onBack={() => {
            setRecoveryDate(undefined);
            onExpandedChange(null);
            setDataVersion((v) => v + 1);
          }}
        />
      </div>
    );
  }

  if (expanded === "water") {
    return (
      <div className="home-view">
        <WaterExpanded
          onBack={() => {
            onExpandedChange(null);
            setDataVersion((v) => v + 1);
          }}
        />
      </div>
    );
  }


  return (
    <div className="home-view">
      <AppHeader onOpenCalendar={onOpenCalendar} onOpenMenu={onOpenMenu} />
      {page === "training" ? (
        <TrainingScreen
          onOpenScreen={onExpandedChange}
          onOpenWorkout={onOpenWorkout}
          onOpenLibrary={onOpenLibrary}
        />
      ) : page === "nutrition" ? (
        <NutritionScreen />
      ) : page !== "status" ? (
        <WidgetPage
          key={page}
          page={page}
          title={SECTIONS.find((s) => s.id === page)!.label}
          navigate={navigate}
          openPlanDay={onOpenPlanDay}
          dataVersion={dataVersion}
        />
      ) : (
        !suspended && (
          <TodayScreen
            onOpenPlanDay={onOpenPlanDay}
            onBuildFromScratch={onBuildFromScratch}
            onUseTemplate={onUseTemplate}
            onOpenScreen={(id, date) => {
              if (id === "nutrition" || id === "water" || id === "supplements") {
                nutritionView.date = date ?? todayISO();
                nutritionView.focus = id === "nutrition" ? null : id;
                onOpenNutrition();
                return;
              }
              if (id === "log-food") {
                setFoodDate(date);
                setNutritionOpen(true);
                return;
              }
              if (id === "recovery") setRecoveryDate(date);
              if (id === "daily-status") setStatusDate(date);
              onExpandedChange(id);
            }}
            onPickWorkout={(date) => {
              setLogDate(date);
              setLogOpen(true);
            }}
          />
        )
      )}

      {logOpen && (
        <LogWorkoutSheet
          initialDate={logDate}
          onClose={() => setLogOpen(false)}
          onSelectDay={onOpenPlanDay}
          onBuildFromScratch={onBuildFromScratch}
          onChanged={async () => setDataVersion((v) => v + 1)}
        />
      )}
    </div>
  );
}
