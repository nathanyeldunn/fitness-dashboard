import { useState } from "react";
import "./App.css";
import { CalendarView } from "./components/CalendarView";
import { WorkoutLogView } from "./components/WorkoutLogView";
import { CustomWorkoutView } from "./components/CustomWorkoutView";
import { GoalsView } from "./components/GoalsView";
import { DataDashboard } from "./components/DataDashboard";
import { HistoryView } from "./components/HistoryView";
import { WorkoutDetailView } from "./components/WorkoutDetailView";
import { SettingsView } from "./components/SettingsView";
import { IconCalendarTab, IconGoals, IconHistory, IconTrends } from "./components/icons";

type Tab = "goals" | "calendar" | "history" | "trends";

type ActiveWorkout = { type: "plan"; dayId: string } | { type: "custom"; date: string };

type HistoryDetail = { dayId: string | null; customWorkoutId: string | null };

function App() {
  const [tab, setTab] = useState<Tab>("calendar");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [activeWorkout, setActiveWorkout] = useState<ActiveWorkout | null>(null);
  const [calendarRefreshSignal, setCalendarRefreshSignal] = useState(0);
  const [historyDetail, setHistoryDetail] = useState<HistoryDetail | null>(null);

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
      {tab === "calendar" && (
        <>
          <div style={{ display: activeWorkout ? "none" : "block" }}>
            <CalendarView
              onSelectDay={(dayId) => setActiveWorkout({ type: "plan", dayId })}
              onBuildFromScratch={(date) => setActiveWorkout({ type: "custom", date })}
              onNavigateToImport={() => setSettingsOpen(true)}
              onOpenSettings={() => setSettingsOpen(true)}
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

      {tab === "goals" && <GoalsView onOpenSettings={() => setSettingsOpen(true)} />}

      {tab === "history" && (
        <HistoryView onOpenSettings={() => setSettingsOpen(true)} onOpenWorkout={(entry) => setHistoryDetail(entry)} />
      )}

      {tab === "trends" && <DataDashboard onOpenSettings={() => setSettingsOpen(true)} />}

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
            className={tab === "history" ? "bottom-tab-bar__tab bottom-tab-bar__tab--active" : "bottom-tab-bar__tab"}
            onClick={() => setTab("history")}
          >
            <IconHistory className="bottom-tab-bar__icon" />
            <span>History</span>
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
