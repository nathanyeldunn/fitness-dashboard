import { useState, type ReactNode } from "react";
import { IconChevronLeft } from "../components/icons";
import { todayState } from "./todayState";

interface Props {
  id: string;
  icon: ReactNode;
  title: string;
  /** Short value on the right of the collapsed row. */
  value?: ReactNode;
  /** Second line under the title. */
  detail?: ReactNode;
  /** 0 to 1; draws the thin bar under the row. */
  progress?: number;
  /** Replaces the value with a larger element such as a ring. */
  aside?: ReactNode;
  children: ReactNode;
}

/** One collapsible row of the day. The body loads the first time it is opened and then stays mounted. */
export function TimelineSection({ id, icon, title, value, detail, progress, aside, children }: Props) {
  const [open, setOpen] = useState(() => todayState.open.has(id));
  const [loaded, setLoaded] = useState(open);

  function toggle() {
    const next = !open;
    setOpen(next);
    setLoaded(true);
    if (next) todayState.open.add(id);
    else todayState.open.delete(id);
  }

  return (
    <section className={open ? "tl-section tl-section--open" : "tl-section"}>
      <button type="button" className="tl-section__head" aria-expanded={open} onClick={toggle}>
        <span className="tl-section__icon">{icon}</span>
        <span className="tl-section__main">
          <span className="tl-section__row">
            <span className="tl-section__title">{title}</span>
            <span className="tl-section__value">{value}</span>
            <IconChevronLeft className="tl-section__chevron" width={18} height={18} />
          </span>
          {detail && <span className="tl-section__detail">{detail}</span>}
          {progress !== undefined && (
            <span className="tl-bar">
              <i style={{ width: `${Math.round(Math.min(1, Math.max(0, progress)) * 100)}%` }} />
            </span>
          )}
        </span>
        {aside}
      </button>
      {loaded && (
        <div className="tl-section__body" hidden={!open}>
          {children}
        </div>
      )}
    </section>
  );
}

/** A row inside a section that opens its own panel, loaded on first open. */
export function SubSection({ id, title, value, children }: { id: string; title: string; value?: ReactNode; children: ReactNode }) {
  const key = `sub:${id}`;
  const [open, setOpen] = useState(() => todayState.open.has(key));
  const [loaded, setLoaded] = useState(open);

  function toggle() {
    setOpen(!open);
    setLoaded(true);
    if (open) todayState.open.delete(key);
    else todayState.open.add(key);
  }

  return (
    <div className={open ? "tl-sub tl-sub--open" : "tl-sub"}>
      <button type="button" className="tl-link" aria-expanded={open} onClick={toggle}>
        <span>{title}</span>
        <span className="tl-sub__value">
          {value}
          <IconChevronLeft className="tl-section__chevron" width={16} height={16} />
        </span>
      </button>
      {loaded && (
        <div className="tl-sub__body" hidden={!open}>
          {children}
        </div>
      )}
    </div>
  );
}
