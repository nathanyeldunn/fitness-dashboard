import { useState } from "react";
import { getAppSecret, setAppSecret } from "../lib/aiApi";
import { isWidgetOn, publishCurrentStreak, setWidgetOn, widgetScript } from "../lib/widgetSync";

export function WidgetSettings() {
  const [secret, setSecret] = useState(getAppSecret() ?? "");
  const [on, setOn] = useState(isWidgetOn);
  const [message, setMessage] = useState<string | null>(null);

  async function copyScript() {
    const value = secret.trim();
    if (!value) return setMessage("Enter your app secret first.");
    setAppSecret(value);
    setWidgetOn(true);
    setOn(true);
    try {
      // Must run before anything slow, or iOS refuses the copy.
      await navigator.clipboard.writeText(widgetScript(window.location.origin, value));
    } catch {
      return setMessage("Couldn't copy the script. Try again.");
    }
    setMessage((await publishCurrentStreak(true)) ?? "Script copied and your streak was sent.");
  }

  return (
    <>
      <p className="muted">
        Shows your days Locked In on the iPhone Home Screen. Only that number and the date leave this phone, and it updates when you open or close the app.
      </p>
      <label className="muted">
        App secret
        <input type="password" autoComplete="off" value={secret} onChange={(e) => setSecret(e.target.value)} />
      </label>
      <button type="button" onClick={() => void copyScript()}>
        Copy widget script
      </button>
      {message && <p role="status">{message}</p>}
      <ol>
        <li>Install the free Scriptable app from the App Store.</li>
        <li>In Scriptable, tap +, paste, and name it Locked In.</li>
        <li>Long-press the Home Screen, add a small Scriptable widget.</li>
        <li>Long-press the widget, choose Edit Widget, and set Script to Locked In.</li>
      </ol>
      <p className="muted">The copied script contains your app secret, so don't share it.</p>
      {on && (
        <button
          type="button"
          className="btn-toggle"
          onClick={() => {
            setWidgetOn(false);
            setOn(false);
            setMessage("This device will stop sending your streak.");
          }}
        >
          Stop sending from this device
        </button>
      )}
    </>
  );
}
