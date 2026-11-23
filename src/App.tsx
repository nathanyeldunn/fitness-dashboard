import { useState } from "react";
import "./App.css";
import { WorkoutLogView } from "./components/WorkoutLogView";
import { CustomWorkoutView } from "./components/CustomWorkoutView";
import { WorkoutsView, type WorkoutsTab } from "./components/WorkoutsView";
import { WorkoutDetailView } from "./components/WorkoutDetailView";
import { SettingsView, type SettingsSection } from "./components/SettingsView";
import { MenuContext } from "./components/MenuContext";
import { SideMenu, type MenuTarget } from "./components/SideMenu";
import { HomeView } from "./components/home/HomeView";
import type { HomeRoute } from "./components/home/types";
import type { HomePageId } from "./components/home/pages";

type Tab = "home" | "workouts";

type ActiveWorkout = { type: "plan"; dayId: string } | { type: "custom"; date: string };

type HistoryDetail = { dayId: string | null; customWorkoutId: string | null };

function App() {
  const [tab, setTab] = useState<Tab>("home");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [activeWorkout, setActiveWorkout] = useState<ActiveWorkout | null>(null);
  const [historyDetail, setHistoryDetail] = useState<HistoryDetail | null>(null);
  const [homeExpanded, setHomeExpanded] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [pageRequest, setPageRequest] = useState<{ id: HomePageId; n: number } | null>(null);
  const [settingsSection, setSettingsSection] = useState<SettingsSection>("home");
  const [workoutsTab, setWorkoutsTab] = useState<WorkoutsTab>("workouts");
  /** Bumped on each menu pick so Workouts/Settings remount on the chosen sub-page. */
  const [navKey, setNavKey] = useState(0);

  const currentTarget: MenuTarget =
    tab === "workouts" ? { kind: "workouts", tab: workoutsTab } : homeExpanded ? { kind: "screen", id: homeExpanded } : { kind: "home" };

  function selectFromMenu(t: MenuTarget) {
    setMenuOpen(false);
    setNavKey((k) => k + 1);
    if (t.kind === "settings") {
      setSettingsSection(t.section);
      setSettingsOpen(true);
    } else if (t.kind === "workouts") {
      setWorkoutsTab(t.tab);
      setTab("workouts");
    } else {
      if (t.kind === "page") setPageRequest((r) => ({ id: t.id, n: (r?.n ?? 0) + 1 }));
      setHomeExpanded(t.kind === "screen" ? t.id : null);
      setTab("home");
    }
  }

  const menu = menuOpen ? <SideMenu current={currentTarget} onSelect={selectFromMenu} onClose={() => setMenuOpen(false)} /> : null;

  if (settingsOpen) {
    return (
      <main className="app-shell">
        <SettingsView key={navKey} initialSection={settingsSection} onBack={() => setSettingsOpen(false)} />
      </main>
    );
  }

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
    <MenuContext.Provider value={() => setMenuOpen(true)}>
    <main className="app-shell">
      <div style={{ display: activeWorkout ? "none" : "block" }}>
        {tab === "home" && (
          <HomeView
            onOpenPlanDay={(dayId) => setActiveWorkout({ type: "plan", dayId })}
            onBuildFromScratch={(date) => setActiveWorkout({ type: "custom", date })}
            onOpenWorkout={(entry) => setHistoryDetail(entry)}
            expanded={homeExpanded}
            pageRequest={pageRequest}
            onExpandedChange={setHomeExpanded}
            onNavigate={(route: HomeRoute) => {
              if (route === "settings") setMenuOpen(true);
              else if (route === "log-workout" || route === "log-food" || route === "expand-today-workout" || route === "expand-calendar" || route === "expand-protein" || route === "expand-water" || route === "expand-weekly-training" || route === "expand-supplements" || route === "expand-micronutrients" || route === "expand-bodyweight" || route === "expand-club" || route === "expand-one-rep-max" || route === "expand-strength-score" || route === "expand-body-map" || route === "expand-weekly-volume" || route === "expand-streak" || route === "expand-trends" || route === "expand-recovery" || route === "expand-daily-status") return;
              else if (route === "trends") { setHomeExpanded("trends"); setTab("home"); } else setTab(route);
            }}
          />
        )}
      </div>
      {activeWorkout?.type === "plan" && (
        <WorkoutLogView
          dayId={activeWorkout.dayId}
          onBack={() => {
            setActiveWorkout(null);
          }}
          onBuildFromScratch={(date) => setActiveWorkout({ type: "custom", date })}
        />
      )}
      {activeWorkout?.type === "custom" && (
        <CustomWorkoutView
          date={activeWorkout.date}
          onBack={() => {
            setActiveWorkout(null);
          }}
          onOpenPlanDay={(dayId) => setActiveWorkout({ type: "plan", dayId })}
        />
      )}

      {tab === "workouts" && (
        <WorkoutsView
          key={navKey}
          initialTab={workoutsTab}
          onOpenSettings={() => setMenuOpen(true)}
          onOpenWorkout={(entry) => setHistoryDetail(entry)}
          onStartCustomWorkout={(date) => {
            setTab("home");
            setActiveWorkout({ type: "custom", date });
          }}
        />
      )}

      {!activeWorkout && menu}
    </main>
    </MenuContext.Provider>
  );
}

export default App;
