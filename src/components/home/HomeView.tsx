import { useEffect, useRef, useState } from "react";
import { getHomeLayout, saveHomeLayout } from "../../lib/db/homeLayout";
import type { HomeWidgetInstance } from "../../lib/db/schema";
import { IconPlus } from "../icons";
import { LogWorkoutSheet } from "../LogWorkoutSheet";
import { PageHeader } from "../PageHeader";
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
import { ProteinExpanded } from "./ProteinExpanded";
import { CalendarExpanded } from "./CalendarExpanded";
import { TodayWorkoutExpanded } from "./TodayWorkoutExpanded";
import { getWidgetDefinition } from "./registry";
import type { HomeRoute } from "./types";
import { AddWidgetSheet, EditWidgetSheet } from "./WidgetSheet";
import { WidgetTile } from "./WidgetTile";
import "./home.css";

interface Props {
  onNavigate: (route: HomeRoute) => void;
  onOpenPlanDay: (dayId: string) => void;
  onBuildFromScratch: (date: string) => void;
  onOpenWorkout: (entry: { dayId: string | null; customWorkoutId: string | null }) => void;
  /** Which widget's expanded view is open (lives in App so it survives full-screen detours). */
  expanded: string | null;
  onExpandedChange: (id: string | null) => void;
}

const SWAP_COOLDOWN_MS = 200;

export function HomeView({ onNavigate, onOpenPlanDay, onBuildFromScratch, onOpenWorkout, expanded, onExpandedChange }: Props) {
  const [widgets, setWidgets] = useState<HomeWidgetInstance[] | null>(null);
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [nutritionOpen, setNutritionOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  /** Bumped when a sheet that can change data closes, so widgets refetch. */
  const [dataVersion, setDataVersion] = useState(0);
  const lastSwap = useRef(0);
  /** Tile just swapped with; ignored until the pointer reaches a different tile (prevents A<->B flip-flop). */
  const lastTarget = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void getHomeLayout().then((w) => !cancelled && setWidgets(w));
    return () => {
      cancelled = true;
    };
  }, []);

  if (widgets === null) return null;

  function navigate(route: HomeRoute) {
    if (route === "expand-today-workout") onExpandedChange("today-workout");
    else if (route === "expand-calendar") onExpandedChange("calendar");
    else if (route === "expand-protein") onExpandedChange("protein");
    else if (route === "expand-water") onExpandedChange("water");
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

  function update(next: HomeWidgetInstance[]) {
    setWidgets(next);
    void saveHomeLayout(next);
  }

  function handleDragOver(id: string, x: number, y: number) {
    if (!widgets || Date.now() - lastSwap.current < SWAP_COOLDOWN_MS) return;
    const targetId = document
      .elementsFromPoint(x, y)
      .map((el) => (el as HTMLElement).closest<HTMLElement>("[data-widget-id]")?.dataset.widgetId)
      .find((wid) => wid && wid !== id);
    if (!targetId) {
      lastTarget.current = null;
      return;
    }
    if (targetId === lastTarget.current) return;
    const from = widgets.findIndex((w) => w.id === id);
    const to = widgets.findIndex((w) => w.id === targetId);
    if (from < 0 || to < 0) return;
    const next = [...widgets];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    lastSwap.current = Date.now();
    lastTarget.current = targetId;
    update(next);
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

  const editingInstance = widgets.find((w) => w.id === editingId) ?? null;

  return (
    <div className={editing ? "home-view home-view--editing" : "home-view"}>
      <PageHeader title="Home" onOpenSettings={() => onNavigate("settings")} />
      <div className="home-toolbar">
        <button type="button" className="home-pill" onClick={() => onExpandedChange("calendar")}>
          Calendar
        </button>
        {editing && (
          <button type="button" className="home-pill" onClick={() => setAdding(true)}>
            + Add widget
          </button>
        )}
        <button type="button" className="home-pill home-toolbar__edit" onClick={() => setEditing(!editing)}>
          {editing ? "Done" : "Edit"}
        </button>
      </div>

      {widgets.length === 0 ? (
        <div className="home-empty">
          <p>Your Home is empty.</p>
          <p className="muted">Add widgets for the at-a-glance numbers you care about.</p>
          <button
            type="button"
            className="primary"
            onClick={() => {
              setEditing(true);
              setAdding(true);
            }}
          >
            Add widget
          </button>
        </div>
      ) : (
        <div className="home-grid">
          {widgets.map((w, i) => (
            <WidgetTile
              key={`${w.id}:${dataVersion}`}
              instance={w}
              def={getWidgetDefinition(w.type)}
              index={i}
              editing={editing}
              navigate={navigate}
              openPlanDay={onOpenPlanDay}
              onEnterEdit={() => setEditing(true)}
              onEditInstance={() => setEditingId(w.id)}
              onRemove={() => update(widgets.filter((x) => x.id !== w.id))}
              onDragOver={handleDragOver}
              onDragEnd={() => {
                lastTarget.current = null;
              }}
            />
          ))}
          {editing && (
            <button type="button" className="home-tile home-tile--small home-add-tile" onClick={() => setAdding(true)}>
              <IconPlus width={28} height={28} />
              <span>Add widget</span>
            </button>
          )}
        </div>
      )}

      {logOpen && (
        <LogWorkoutSheet
          onClose={() => setLogOpen(false)}
          onSelectDay={onOpenPlanDay}
          onBuildFromScratch={onBuildFromScratch}
          onChanged={async () => setDataVersion((v) => v + 1)}
        />
      )}
      {adding && (
        <AddWidgetSheet
          placed={widgets}
          onClose={() => setAdding(false)}
          onAdd={(inst) => {
            update([...widgets, inst]);
            setAdding(false);
          }}
        />
      )}
      {editingInstance && (
        <EditWidgetSheet
          instance={editingInstance}
          onChange={(next) => update(widgets.map((w) => (w.id === next.id ? next : w)))}
          onRemove={() => {
            update(widgets.filter((w) => w.id !== editingInstance.id));
            setEditingId(null);
          }}
          onClose={() => setEditingId(null)}
        />
      )}
    </div>
  );
}
