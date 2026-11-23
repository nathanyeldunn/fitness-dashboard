import { useLayoutEffect, useRef, useState } from "react";
import type { HomeWidgetInstance } from "../../lib/db/schema";
import { IconX } from "../icons";
import type { HomeRoute, WidgetDefinition } from "./types";

interface Props {
  instance: HomeWidgetInstance;
  def: WidgetDefinition | undefined;
  index: number;
  editing: boolean;
  navigate: (route: HomeRoute) => void;
  openPlanDay: (dayId: string) => void;
  onEnterEdit: () => void;
  onEditInstance: () => void;
  onRemove: () => void;
  /** Reports the pointer while this tile is being dragged so the grid can reorder. */
  onDragOver: (id: string, clientX: number, clientY: number) => void;
  onDragEnd: () => void;
}

const LONG_PRESS_MS = 450;
const MOVE_SLOP_PX = 8;

/** One placed widget: size-aware tile, optional paged (swipe) shell, and the long-press / drag / tap gestures. */
export function WidgetTile({
  instance,
  def,
  index,
  editing,
  navigate,
  openPlanDay,
  onEnterEdit,
  onEditInstance,
  onRemove,
  onDragOver,
  onDragEnd,
}: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const [pageIndex, setPageIndex] = useState(0);
  const g = useRef({
    mode: "idle" as "idle" | "pending" | "drag",
    startX: 0,
    startY: 0,
    grabX: 0,
    grabY: 0,
    px: 0,
    py: 0,
    moved: false,
    longPressed: false,
    timer: 0,
  });

  function applyTransform() {
    const el = ref.current;
    if (!el) return;
    el.style.transform = "none";
    const r = el.getBoundingClientRect();
    const { px, py, grabX, grabY } = g.current;
    el.style.transform = `translate(${px - grabX - r.left}px, ${py - grabY - r.top}px) scale(1.04)`;
  }

  // After a reorder the tile's natural slot moves; re-anchor it under the finger.
  useLayoutEffect(() => {
    if (g.current.mode === "drag") applyTransform();
  }, [index]);

  function finish() {
    window.clearTimeout(g.current.timer);
    if (g.current.mode === "drag") onDragEnd();
    if (ref.current) ref.current.style.transform = "";
    g.current.mode = "idle";
    setDragging(false);
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    // Inline controls (Start, +8 oz, …) handle their own taps; they never start a tile gesture.
    if (!editing && (e.target as HTMLElement).closest("button, input, select, a")) return;
    const r = e.currentTarget.getBoundingClientRect();
    const s = g.current;
    s.mode = "pending";
    s.startX = s.px = e.clientX;
    s.startY = s.py = e.clientY;
    s.grabX = e.clientX - r.left;
    s.grabY = e.clientY - r.top;
    s.moved = false;
    s.longPressed = false;
    if (!editing) {
      s.timer = window.setTimeout(() => {
        if (g.current.mode === "pending" && !g.current.moved) {
          g.current.longPressed = true;
          onEnterEdit();
        }
      }, LONG_PRESS_MS);
    }
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const s = g.current;
    if (s.mode === "idle") return;
    s.px = e.clientX;
    s.py = e.clientY;
    if (!s.moved && Math.hypot(e.clientX - s.startX, e.clientY - s.startY) > MOVE_SLOP_PX) {
      s.moved = true;
      window.clearTimeout(s.timer);
      if (editing && s.mode === "pending") {
        s.mode = "drag";
        setDragging(true);
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Capture is best-effort; pointermove still arrives while over the tile.
        }
      }
    }
    if (s.mode === "drag") {
      applyTransform();
      onDragOver(instance.id, e.clientX, e.clientY);
    }
  }

  function handlePointerUp() {
    const s = g.current;
    const wasTap = s.mode === "pending" && !s.moved && !s.longPressed;
    finish();
    if (!wasTap) return;
    if (editing) onEditInstance();
    else if (def) void (def.resolveRoute ? def.resolveRoute() : Promise.resolve(def.route)).then(navigate);
  }

  const pageIds = instance.paged && def?.pages && (def.pagedSizes ?? [instance.size]).includes(instance.size) ? def.pages.filter((p) => instance.pages.includes(p.id)) : [];
  const isPaged = pageIds.length > 1;

  const className = [
    "home-tile",
    `home-tile--${instance.size}`,
    editing ? "home-tile--editing" : "",
    dragging ? "home-tile--dragging" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      ref={ref}
      className={className}
      data-widget-id={instance.id}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={finish}
      onContextMenu={(e) => e.preventDefault()}
    >
      {!def ? (
        <div className="home-tile__missing">Widget unavailable</div>
      ) : isPaged ? (
        <>
          <div
            className="home-tile__pages"
            onScroll={(e) => {
              const el = e.currentTarget;
              setPageIndex(Math.round(el.scrollLeft / el.clientWidth));
            }}
          >
            {pageIds.map((p) => (
              <div key={p.id} className="home-tile__page">
                {def.render({ size: instance.size, settings: instance.settings, page: p.id, navigate, openPlanDay })}
              </div>
            ))}
          </div>
          <div className="home-tile__dots" aria-hidden="true">
            {pageIds.map((p, i) => (
              <span key={p.id} className={i === pageIndex ? "home-tile__dot home-tile__dot--on" : "home-tile__dot"} />
            ))}
          </div>
        </>
      ) : (
        <div className="home-tile__body">
          {def.render({ size: instance.size, settings: instance.settings, page: null, navigate, openPlanDay })}
        </div>
      )}
      {editing && (
        <button
          type="button"
          className="home-tile__remove"
          aria-label={`Remove ${def?.title ?? "widget"}`}
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          onClick={onRemove}
        >
          <IconX width={14} height={14} strokeWidth={2.5} />
        </button>
      )}
    </div>
  );
}
