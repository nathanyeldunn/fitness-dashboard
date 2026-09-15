import { useState } from "react";
import "./App.css";
import { CalendarView } from "./components/CalendarView";
import { WorkoutLogView } from "./components/WorkoutLogView";
import { CustomWorkoutView } from "./components/CustomWorkoutView";
import { GoalsView } from "./components/GoalsView";
import { DataDashboard } from "./components/DataDashboard";
import { SettingsView } from "./components/SettingsView";
import { IconCalendarTab, IconGoals, IconMenu, IconTrends } from "./components/icons";

type Tab = "goals" | "calendar" | "trends";

type ActiveWorkout = { type: "plan"; dayId: string } | { type: "custom"; date: string };

function App() {
  const [tab, setTab] = useState<Tab>("calendar");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [activeWorkout, setActiveWorkout] = useState<ActiveWorkout | null>(null);
  const [calendarRefreshSignal, setCalendarRefreshSignal] = useState(0);

  if (settingsOpen) {
    return (
      <main className="app-shell">
        <SettingsView onBack={() => setSettingsOpen(false)} />
      </main>
    );
  }

  const showTabBar = !activeWorkout;

  return (
    <main className="app-shell">
      {showTabBar && (
        <div className="app-topbar">
          <button
            type="button"
            className="app-topbar__menu-btn"
            aria-label="Settings"
            onClick={() => setSettingsOpen(true)}
          >
            <IconMenu width={22} height={22} />
          </button>
        </div>
      )}

      {tab === "calendar" && (
        <>
          <div style={{ display: activeWorkout ? "none" : "block" }}>
            <CalendarView
              onSelectDay={(dayId) => setActiveWorkout({ type: "plan", dayId })}
              onBuildFromScratch={(date) => setActiveWorkout({ type: "custom", date })}
              onNavigateToImport={() => setSettingsOpen(true)}
              refreshSignal={calendarRefreshSignal}
            />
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
        </>
      )}

      {tab === "goals" && <GoalsView />}

      {tab === "trends" && <DataDashboard />}

      {showTabBar && (
        <nav className="bottom-tab-bar">
          <button
            type="button"
            className={tab === "goals" ? "bottom-tab-bar__tab bottom-tab-bar__tab--active" : "bottom-tab-bar__tab"}
            onClick={() => setTab("goals")}
          >
            <IconGoals className="bottom-tab-bar__icon" />
            <span>Goals</span>
          </button>
          <button
            type="button"
            className="bottom-tab-bar__center"
            aria-current={tab === "calendar"}
            onClick={() => setTab("calendar")}
          >
            <IconCalendarTab className="bottom-tab-bar__center-icon" />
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
