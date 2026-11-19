import type { ReactNode } from "react";
import { IconChevronLeft } from "../icons";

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
        <span className="expanded__spacer" />
      </div>
      {children}
    </div>
  );
}
