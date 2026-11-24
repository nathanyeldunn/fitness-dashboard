import { useLayoutEffect, useRef, useState } from "react";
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
import { HOME_PAGES, type HomePageId } from "./pages";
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
  /** Menu request to show a page; `n` changes on every request so the same page can be asked for twice. */
  pageRequest?: { id: HomePageId; n: number } | null;
}

export function HomeView({ onNavigate, onOpenPlanDay, onBuildFromScratch, onOpenWorkout, expanded, onExpandedChange: setExpanded, pageRequest }: Props) {
  const [activePage, setActivePage] = useState<HomePageId>("status");
  const [editing, setEditing] = useState(false);
  const [nutritionOpen, setNutritionOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  /** Date the Recovery view opens on (set when opened from a Calendar day). */
  const [recoveryDate, setRecoveryDate] = useState<string | undefined>(undefined);
  /** Bumped when a sheet that can change data closes, so widgets refetch. */
  const [dataVersion, setDataVersion] = useState(0);
  const pagerRef = useRef<HTMLDivElement>(null);
  const showingPager = expanded === null && !nutritionOpen;

  /** Coming back from an expanded view, return to the page you left. */
  useLayoutEffect(() => {
    const el = pagerRef.current;
    if (el) el.scrollLeft = HOME_PAGES.findIndex((p) => p.id === activePage) * el.clientWidth;
  }, [showingPager]); // eslint-disable-line react-hooks/exhaustive-deps

  /**
   * Fresh open always lands on Status. The pager's content loads in after first paint, which on iOS can leave it
   * snapped to a later page, so re-pin to Status a few times until the user touches anything.
   */
  useLayoutEffect(() => {
    const el = pagerRef.current;
    if (!el) return;
    let touched = false;
    const pin = () => {
      if (!touched) el.scrollLeft = 0;
    };
    const stop = () => {
      touched = true;
    };
    window.addEventListener("pointerdown", stop, { once: true, capture: true });
    window.addEventListener("touchstart", stop, { once: true, capture: true, passive: true });
    pin();
    const timers = [50, 200, 500, 1000, 2000].map((ms) => window.setTimeout(pin, ms));
    return () => {
      timers.forEach(window.clearTimeout);
      window.removeEventListener("pointerdown", stop, true);
      window.removeEventListener("touchstart", stop, true);
    };
  }, []);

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

  /** Menu asked for a page: show it. */
  useLayoutEffect(() => {
    if (!pageRequest) return;
    originRef.current = null;
    setActivePage(pageRequest.id);
    const el = pagerRef.current;
    if (el) el.scrollLeft = HOME_PAGES.findIndex((p) => p.id === pageRequest.id) * el.clientWidth;
  }, [pageRequest]);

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
          date={todayISO()}
          backLabel="Home"
          onBack={() => {
            setNutritionOpen(false);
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
          onBack={() => {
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
            const backToCalendar = recoveryDate !== undefined;
            setRecoveryDate(undefined);
            onExpandedChange(backToCalendar ? "calendar" : null);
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


  const pageIndex = HOME_PAGES.findIndex((p) => p.id === activePage);

  return (
    <div className="home-view">
      <div
        ref={pagerRef}
        className={editing ? "home-pager home-pager--locked" : "home-pager"}
        onScroll={(e) => {
          const el = e.currentTarget;
          const i = Math.round(el.scrollLeft / Math.max(1, el.clientWidth));
          const next = HOME_PAGES[i]?.id;
          if (next && next !== activePage) setActivePage(next);
        }}
      >
        {HOME_PAGES.map((p) => (
          <section key={p.id} className="home-pager__page" aria-label={p.label}>
            <WidgetPage
              page={p.id}
              title={p.label}
              navigate={navigate}
              openPlanDay={onOpenPlanDay}
              onOpenMenu={() => onNavigate("settings")}
              dataVersion={dataVersion}
              onEditingChange={setEditing}
            />
          </section>
        ))}
      </div>

      <nav className="home-tabbar" aria-label="Pages">
        {HOME_PAGES.map((p, i) => (
          <button
            key={p.id}
            type="button"
            className={i === pageIndex ? "home-tabbar__tab home-tabbar__tab--on" : "home-tabbar__tab"}
            aria-current={i === pageIndex ? "page" : undefined}
            onClick={() => {
              const el = pagerRef.current;
              if (el) el.scrollTo({ left: i * el.clientWidth, behavior: "smooth" });
              setActivePage(p.id);
            }}
          >
            {p.label}
          </button>
        ))}
      </nav>

      {logOpen && (
        <LogWorkoutSheet
          onClose={() => setLogOpen(false)}
          onSelectDay={onOpenPlanDay}
          onBuildFromScratch={onBuildFromScratch}
          onChanged={async () => setDataVersion((v) => v + 1)}
        />
      )}
    </div>
  );
}
