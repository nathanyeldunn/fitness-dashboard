import type { ReactNode } from "react";
import { IconChevronLeft, IconMenu } from "../icons";
import { useOpenMenu } from "../MenuContext";
import { useEmbeddedDate } from "./embedded";

interface Props {
  title: string;
  subtitle?: string;
  onBack: () => void;
  /** Where Back goes, for screen readers; defaults to "Home". */
  backLabel?: string;
  children: ReactNode;
}

/** Full-page frame for a widget's expanded view: back to Home, title, content. Shared by every widget's expanded view. */
export function ExpandedShell({ title, subtitle, onBack, backLabel = "Home", children }: Props) {
  const openMenu = useOpenMenu();
  if (useEmbeddedDate() !== null) return <>{children}</>;
  return (
    <div className="expanded">
      <div className="expanded__bar">
        <button type="button" className="expanded__back" aria-label={`Back to ${backLabel}`} onClick={onBack}>
          <IconChevronLeft width={26} height={26} />
        </button>
        <div className="expanded__title">
          <h1>{title}</h1>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {openMenu ? (
          <button type="button" className="expanded__menu" aria-label="Menu" onClick={openMenu}>
            <IconMenu width={20} height={20} />
          </button>
        ) : null}
      </div>
      {children}
    </div>
  );
}
