import type { ReactNode } from "react";
import { IconChevronLeft, IconMenu } from "../icons";
import { useOpenMenu } from "../MenuContext";

interface Props {
  title: string;
  subtitle?: string;
  onBack: () => void;
  /** Text next to the back chevron; defaults to "Home". */
  backLabel?: string;
  children: ReactNode;
}

/** Full-page frame for a widget's expanded view: back to Home, title, content. Shared by every widget's expanded view. */
export function ExpandedShell({ title, subtitle, onBack, backLabel = "Home", children }: Props) {
  const openMenu = useOpenMenu();
  return (
    <div className="expanded">
      <div className="expanded__bar">
        <button type="button" className="expanded__back" onClick={onBack}>
          <IconChevronLeft width={18} height={18} />
          <span>{backLabel}</span>
        </button>
        <div className="expanded__title">
          <h1>{title}</h1>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {openMenu ? (
          <button type="button" className="expanded__menu" aria-label="Menu" onClick={openMenu}>
            <IconMenu width={20} height={20} />
          </button>
        ) : (
          <span className="expanded__spacer" />
        )}
      </div>
      {children}
    </div>
  );
}
