import { useState } from "react";
import "./App.css";
import { CalendarView } from "./components/CalendarView";
import { WorkoutLogView } from "./components/WorkoutLogView";
import { CustomWorkoutView } from "./components/CustomWorkoutView";
import { DataDashboard } from "./components/DataDashboard";
import { WorkoutsView } from "./components/WorkoutsView";
import { WorkoutDetailView } from "./components/WorkoutDetailView";
import { SettingsView } from "./components/SettingsView";
import { IconDumbbell, IconHome, IconTrends } from "./components/icons";
import { HomeView } from "./components/home/HomeView";
import type { HomeRoute } from "./components/home/types";

type Tab = "home" | "calendar" | "workouts" | "trends";

type ActiveWorkout = { type: "plan"; dayId: string } | { type: "custom"; date: string };

type HistoryDetail = { dayId: string | null; customWorkoutId: string | null };

function App() {
  const [tab, setTab] = useState<Tab>("home");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [activeWorkout, setActiveWorkout] = useState<ActiveWorkout | null>(null);
  const [calendarRefreshSignal, setCalendarRefreshSignal] = useState(0);
  const [historyDetail, setHistoryDetail] = useState<HistoryDetail | null>(null);
  const [homeExpanded, setHomeExpanded] = useState<string | null>(null);

  if (settingsOpen) {
    return (
      <main className="app-shell">
        <SettingsView onBack={() => setSettingsOpen(false)} />
      </main>
    );
  }

  const showTabBar = !activeWorkout;

  if (historyDetail) {
    return (
      <main className="app-shell">
        <WorkoutDetailView
          dayId={historyDetail.dayId}
          customWorkoutId={historyDetail.customWorkoutId}
          onBack={() => setHistoryDetail(null)}
        />
      </main>
    );
  }

  return (
    <main className="app-shell">
      <div style={{ display: activeWorkout ? "none" : "block" }}>
        {tab === "home" && (
          <HomeView
            onOpenPlanDay={(dayId) => setActiveWorkout({ type: "plan", dayId })}
            onBuildFromScratch={(date) => setActiveWorkout({ type: "custom", date })}
            onOpenWorkout={(entry) => setHistoryDetail(entry)}
            expanded={homeExpanded}
            onExpandedChange={setHomeExpanded}
            onNavigate={(route: HomeRoute) => {
              if (route === "settings") setSettingsOpen(true);
              else if (route === "nutrition" || route === "log-workout" || route === "expand-today-workout" || route === "expand-calendar" || route === "expand-protein" || route === "expand-water" || route === "expand-weekly-training" || route === "expand-supplements" || route === "expand-micronutrients" || route === "expand-bodyweight" || route === "expand-club" || route === "expand-one-rep-max" || route === "expand-strength-score") return;
              else setTab(route);
            }}
          />
        )}
        {tab === "calendar" && (
          <CalendarView
            onSelectDay={(dayId) => setActiveWorkout({ type: "plan", dayId })}
            onBuildFromScratch={(date) => setActiveWorkout({ type: "custom", date })}
            onNavigateToImport={() => setSettingsOpen(true)}
            onOpenSettings={() => setSettingsOpen(true)}
            refreshSignal={calendarRefreshSignal}
          />
        )}
      </div>
      {activeWorkout?.type === "plan" && (
        <WorkoutLogView
          dayId={activeWorkout.dayId}
          onBack={() => {
            setActiveWorkout(null);
            setCalendarRefreshSignal((n) => n + 1);
          }}
          onBuildFromScratch={(date) => setActiveWorkout({ type: "custom", date })}
        />
      )}
      {activeWorkout?.type === "custom" && (
        <CustomWorkoutView
          date={activeWorkout.date}
          onBack={() => {
            setActiveWorkout(null);
            setCalendarRefreshSignal((n) => n + 1);
          }}
          onOpenPlanDay={(dayId) => setActiveWorkout({ type: "plan", dayId })}
        />
      )}

      {tab === "workouts" && (
        <WorkoutsView
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenWorkout={(entry) => setHistoryDetail(entry)}
          onStartCustomWorkout={(date) => {
            setTab("home");
            setActiveWorkout({ type: "custom", date });
          }}
        />
      )}

      {tab === "trends" && <DataDashboard onOpenSettings={() => setSettingsOpen(true)} />}

      {showTabBar && (
        <nav className="bottom-tab-bar">
          <button
            type="button"
            className={tab === "workouts" ? "bottom-tab-bar__tab bottom-tab-bar__tab--active" : "bottom-tab-bar__tab"}
            onClick={() => setTab("workouts")}
          >
            <IconDumbbell className="bottom-tab-bar__icon bottom-tab-bar__icon--barbell" />
            <span>Workouts</span>
          </button>
          <button
            type="button"
            className="bottom-tab-bar__center"
            aria-current={tab === "home"}
            onClick={() => setTab("home")}
          >
            <IconHome className="bottom-tab-bar__center-icon" />
          </button>
          <button
            type="button"
            className={tab === "trends" ? "bottom-tab-bar__tab bottom-tab-bar__tab--active" : "bottom-tab-bar__tab"}
            onClick={() => setTab("trends")}
          >
            <IconTrends className="bottom-tab-bar__icon" />
            <span>Trends</span>
          </button>
        </nav>
      )}
    </main>
  );
}

export default App;
