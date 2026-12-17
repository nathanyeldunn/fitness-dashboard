import { nutritionView } from "./nutrition/view";
import { todayISO } from "./lib/dateUtils";
import { useState } from "react";
import "./App.css";
import "./shell/shell.css";
import { WorkoutLogView } from "./components/WorkoutLogView";
import { CustomWorkoutView } from "./components/CustomWorkoutView";
import { WorkoutsView, type WorkoutsTab } from "./components/WorkoutsView";
import { WorkoutDetailView } from "./components/WorkoutDetailView";
import { SettingsView, type SettingsSection } from "./components/SettingsView";
import { MenuContext } from "./components/MenuContext";
import { SideMenu, type MenuTarget } from "./components/SideMenu";
import { HomeView } from "./components/home/HomeView";
import type { HomeRoute } from "./components/home/types";
import { BottomTabBar } from "./shell/BottomTabBar";
import { Sidebar } from "./shell/Sidebar";
import { resetTodayDate } from "./timeline/todayState";
import { sectionForScreen, type SectionId } from "./shell/nav";

type ActiveWorkout = { type: "plan"; dayId: string } | { type: "custom"; date: string };

type HistoryDetail = { dayId: string | null; customWorkoutId: string | null };

function App() {
  const [section, setSection] = useState<SectionId>("status");
  /** Library sub-page on screen, or null. */
  const [library, setLibrary] = useState<WorkoutsTab | null>(null);
  /** Settings sub-page on screen, or null. */
  const [settings, setSettings] = useState<SettingsSection | null>(null);
  const [activeWorkout, setActiveWorkout] = useState<ActiveWorkout | null>(null);
  const [historyDetail, setHistoryDetail] = useState<HistoryDetail | null>(null);
  const [homeExpanded, setHomeExpanded] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  /** Bumped on each navigation pick so the target view remounts fresh. */
  const [navKey, setNavKey] = useState(0);

  const currentTarget: MenuTarget = settings
    ? { kind: "settings", section: settings }
    : library
      ? { kind: "workouts", tab: library }
      : homeExpanded
        ? { kind: "screen", id: homeExpanded }
        : { kind: "page", id: section };

  function go(target: MenuTarget) {
    // The calendar now lives on the Training tab.
    const t: MenuTarget = target.kind === "screen" && target.id === "calendar" ? { kind: "page", id: "training" } : target;
    // Food, water and supplements live on the Nutrition tab; daily status is on Today.
    if (target.kind === "screen" && (target.id === "protein" || target.id === "water" || target.id === "supplements")) {
      nutritionView.date = todayISO();
      nutritionView.focus = target.id === "protein" ? null : target.id;
      return go({ kind: "page", id: "nutrition" });
    }
    if (target.kind === "screen" && target.id === "daily-status") return go({ kind: "page", id: "status" });
    // Picking the Today tab goes back to today's date.
    if (t.kind === "page" && t.id === "status") resetTodayDate();
    setMenuOpen(false);
    setNavKey((k) => k + 1);
    setHistoryDetail(null);
    window.scrollTo(0, 0);
    if (t.kind === "settings") {
      setSettings(t.section);
      return;
    }
    setSettings(null);
    if (t.kind === "workouts") {
      setLibrary(t.tab);
      setSection("training");
      setHomeExpanded(null);
    } else {
      setLibrary(null);
      setSection(t.kind === "page" ? t.id : sectionForScreen(t.id));
      setHomeExpanded(t.kind === "screen" ? t.id : null);
    }
  }

  const openMenu = () => setMenuOpen(true);
  /** Sidebar, tab bar and menu are hidden while logging a workout. */
  const chrome = !activeWorkout;

  let view;
  if (settings) {
    view = <SettingsView key={navKey} initialSection={settings} onBack={() => setSettings(null)} />;
  } else if (historyDetail) {
    view = (
      <WorkoutDetailView dayId={historyDetail.dayId} customWorkoutId={historyDetail.customWorkoutId} onBack={() => setHistoryDetail(null)} />
    );
  } else {
    view = (
      <>
        {!library && (
          <div style={{ display: activeWorkout ? "none" : "block" }}>
            <HomeView
              key={navKey}
              page={section}
              suspended={activeWorkout !== null}
              onUseTemplate={() => go({ kind: "workouts", tab: "templates" })}
              onOpenMenu={openMenu}
              onOpenLibrary={(tab) => go({ kind: "workouts", tab })}
              onOpenCalendar={() => go({ kind: "screen", id: "calendar" })}
              onOpenNutrition={() => go({ kind: "page", id: "nutrition" })}
              onOpenPlanDay={(dayId) => setActiveWorkout({ type: "plan", dayId })}
              onBuildFromScratch={(date) => setActiveWorkout({ type: "custom", date })}
              onOpenWorkout={(entry) => setHistoryDetail(entry)}
              expanded={homeExpanded}
              onExpandedChange={setHomeExpanded}
              onNavigate={(route: HomeRoute) => {
                if (route === "settings") openMenu();
                else if (route === "workouts") go({ kind: "workouts", tab: "workouts" });
                else if (route === "trends") setHomeExpanded("trends");
              }}
            />
          </div>
        )}
        {activeWorkout?.type === "plan" && (
          <WorkoutLogView
            dayId={activeWorkout.dayId}
            onBack={() => setActiveWorkout(null)}
            onBuildFromScratch={(date) => setActiveWorkout({ type: "custom", date })}
          />
        )}
        {activeWorkout?.type === "custom" && (
          <CustomWorkoutView
            date={activeWorkout.date}
            onBack={() => setActiveWorkout(null)}
            onOpenPlanDay={(dayId) => setActiveWorkout({ type: "plan", dayId })}
          />
        )}
        {library && !activeWorkout && (
          <WorkoutsView
            key={navKey}
            initialTab={library}
            onBack={() => go({ kind: "page", id: "training" })}
            onOpenWorkout={(entry) => setHistoryDetail(entry)}
            onStartCustomWorkout={(date) => {
              setLibrary(null);
              setActiveWorkout({ type: "custom", date });
            }}
          />
        )}
      </>
    );
  }

  return (
    <MenuContext.Provider value={openMenu}>
      {chrome && (
        <Sidebar
          active={settings || library ? null : section}
          activeLibrary={settings ? null : library}
          settingsActive={settings !== null}
          onSelect={(id) => go({ kind: "page", id })}
          onOpenLibrary={(tab) => go({ kind: "workouts", tab })}
          onOpenSettings={() => go({ kind: "settings", section: "home" })}
        />
      )}
      <main className={chrome ? "app-shell app-shell--tabbed" : "app-shell"}>
        {view}
        {chrome && menuOpen && <SideMenu current={currentTarget} onSelect={go} onClose={() => setMenuOpen(false)} />}
      </main>
      {chrome && <BottomTabBar active={settings ? null : section} onSelect={(id) => go({ kind: "page", id })} />}
    </MenuContext.Provider>
  );
}

export default App;
