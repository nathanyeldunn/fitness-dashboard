import { useState } from "react";
import { getShowChange, setShowChange, type ChangeKind } from "../lib/changePrefs";
import { getThemePref, setThemePref, type ThemePref } from "../theme/theme";

const OPTIONS: { value: ThemePref; label: string }[] = [
  { value: "dark", label: "Dark" },
  { value: "light", label: "Light" },
  { value: "system", label: "System" },
];

export function AppearanceSettings() {
  const [pref, setPref] = useState(getThemePref);
  return (
    <>
      <p className="settings-view__section-label">Theme</p>
      <div className="workouts-view__tabs" role="group" aria-label="Theme">
        {OPTIONS.map((o) => (
          <button
            key={o.value}
            type="button"
            className="btn-toggle btn-toggle--sm"
            aria-pressed={pref === o.value}
            onClick={() => {
              setThemePref(o.value);
              setPref(o.value);
            }}
          >
            {o.label}
          </button>
        ))}
      </div>
      <ChangeSwitch kind="lb" label="Strength change in pounds" />
      <ChangeSwitch kind="percent" label="Strength change in percent" />
    </>
  );
}

function ChangeSwitch({ kind, label }: { kind: ChangeKind; label: string }) {
  const [on, setOn] = useState(() => getShowChange(kind));
  return (
    <>
      <p className="settings-view__section-label">{label}</p>
      <div className="workouts-view__tabs" role="group" aria-label={label}>
        {[true, false].map((show) => (
          <button
            key={String(show)}
            type="button"
            className="btn-toggle btn-toggle--sm"
            aria-pressed={on === show}
            onClick={() => {
              setShowChange(kind, show);
              setOn(show);
            }}
          >
            {show ? "On" : "Off"}
          </button>
        ))}
      </div>
    </>
  );
}
