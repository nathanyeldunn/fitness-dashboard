import { useEffect, useRef, type ReactNode } from "react";

interface Props {
  onClose: () => void;
  /** Extra class on the panel, alongside `day-sheet`. */
  className?: string;
  children: ReactNode;
}

const CLOSE_DRAG_THRESHOLD_PX = 90;

// Count of open sheets, so a sheet swapping for another (e.g. the trend sheet
// handing off to the detail sheet) never unlocks scroll while one is still open.
let openSheetCount = 0;

/**
 * Shared bottom sheet: dimmed backdrop, tap-outside-to-close, swipe-down-to-close
 * on the drag handle, and background scroll lock while open.
 *
 * Swipe-down: the sheet follows the finger while dragging, then either closes
 * (past the threshold) or snaps back. Only the handle is a drag target, so
 * scrolling the sheet's own content is never hijacked. The live drag is applied
 * directly to the DOM (not React state) — a re-render per pointermove is
 * expensive enough to visibly stall the tree behind the sheet.
 */
export function Sheet({ onClose, className, children }: Props) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const dragStartY = useRef<number | null>(null);

  useEffect(() => {
    openSheetCount += 1;
    document.body.style.overflow = "hidden";
    return () => {
      openSheetCount -= 1;
      if (openSheetCount === 0) document.body.style.overflow = "";
    };
  }, []);

  function handleDragStart(e: React.PointerEvent<HTMLDivElement>) {
    dragStartY.current = e.clientY;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // No-op: capture is a nice-to-have (keeps the drag tracking outside the
      // handle's bounds) — pointermove/pointerup still fire without it.
    }
  }

  function handleDragMove(e: React.PointerEvent<HTMLDivElement>) {
    if (dragStartY.current === null || !sheetRef.current) return;
    const delta = Math.max(0, e.clientY - dragStartY.current);
    sheetRef.current.style.transition = "none";
    sheetRef.current.style.transform = delta ? `translateY(${delta}px)` : "";
  }

  function handleDragEnd(e: React.PointerEvent<HTMLDivElement>) {
    if (dragStartY.current === null) return;
    const delta = Math.max(0, e.clientY - dragStartY.current);
    dragStartY.current = null;
    if (sheetRef.current) {
      sheetRef.current.style.transition = "";
      sheetRef.current.style.transform = "";
    }
    if (delta > CLOSE_DRAG_THRESHOLD_PX) onClose();
  }

  return (
    <div className="day-sheet-backdrop" onClick={onClose}>
      <div className={className ? `day-sheet ${className}` : "day-sheet"} ref={sheetRef} onClick={(e) => e.stopPropagation()}>
        <div
          className="day-sheet__handle"
          onPointerDown={handleDragStart}
          onPointerMove={handleDragMove}
          onPointerUp={handleDragEnd}
          onPointerCancel={handleDragEnd}
        />
        {children}
      </div>
    </div>
  );
}
