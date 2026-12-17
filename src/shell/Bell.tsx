import { useState } from "react";
import { IconBell } from "../components/icons";
import { Sheet } from "../components/Sheet";
import type { NextActionRoute } from "../lib/dailyStatus/nextAction";
import { todayISO } from "../lib/dateUtils";
import { getNextActions } from "../lib/db/nextActionData";
import { useDbData } from "../timeline/useDbData";

/** What is still worth doing today. */
export function Bell({ onAction }: { onAction: (route: NextActionRoute) => void }) {
  const [open, setOpen] = useState(false);
  const actions = useDbData(`bell:${todayISO()}`, getNextActions) ?? [];
  return (
    <>
      <button type="button" className="app-header__btn bell" aria-label={`Notifications, ${actions.length} to do`} onClick={() => setOpen(true)}>
        <IconBell width={24} height={24} />
        {actions.length > 0 && <span className="bell__count">{actions.length}</span>}
      </button>
      {open && (
        <Sheet onClose={() => setOpen(false)}>
          <div className="progressive-overload-sheet__header">
            <h2>Still to do</h2>
            <button type="button" className="link-button" onClick={() => setOpen(false)}>
              Done
            </button>
          </div>
          {actions.length === 0 && <p className="muted">You're on track today.</p>}
          {actions.map((a) => (
            <button
              key={a.id}
              type="button"
              className="expanded__row expanded__linkrow"
              onClick={() => {
                setOpen(false);
                if (a.route) onAction(a.route);
              }}
            >
              <span>{a.title}</span>
              <span className="muted">›</span>
            </button>
          ))}
        </Sheet>
      )}
    </>
  );
}
