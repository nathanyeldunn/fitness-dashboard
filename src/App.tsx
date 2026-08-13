import { useState } from "react";
import "./App.css";
import { FileUpload } from "./components/FileUpload";
import { ConfirmationScreen } from "./components/ConfirmationScreen";
import { ImportSummary } from "./components/ImportSummary";
import { CalendarView } from "./components/CalendarView";
import { WorkoutLogView } from "./components/WorkoutLogView";
import { ManageImportedPlans } from "./components/ManageImportedPlans";
import { GoalsView } from "./components/GoalsView";
import { DataDashboard } from "./components/DataDashboard";
import type { ParsedWorkbook } from "./lib/parser/parseFile";

type ImportScreen =
  | { name: "upload" }
  | { name: "reviewing"; parsed: ParsedWorkbook }
  | { name: "imported"; planId: string; planName: string };

type Tab = "calendar" | "goals" | "dashboard" | "import";

function App() {
  const [tab, setTab] = useState<Tab>("calendar");
  const [importScreen, setImportScreen] = useState<ImportScreen>({ name: "upload" });
  const [activeDayId, setActiveDayId] = useState<string | null>(null);
  const [calendarRefreshSignal, setCalendarRefreshSignal] = useState(0);

  return (
    <main className="app-shell">
      <header className="app-header-row">
        <span className="app-header">Locked In Fitness Calendar</span>
        <nav className="app-nav">
          <button
            type="button"
            className={tab === "calendar" ? "app-nav__tab app-nav__tab--active" : "app-nav__tab"}
            onClick={() => setTab("calendar")}
          >
            Calendar
          </button>
          <button
            type="button"
            className={tab === "goals" ? "app-nav__tab app-nav__tab--active" : "app-nav__tab"}
            onClick={() => setTab("goals")}
          >
            Goals
          </button>
          <button
            type="button"
            className={tab === "dashboard" ? "app-nav__tab app-nav__tab--active" : "app-nav__tab"}
            onClick={() => setTab("dashboard")}
          >
            Trends
          </button>
          <button
            type="button"
            className={tab === "import" ? "app-nav__tab app-nav__tab--active" : "app-nav__tab"}
            onClick={() => setTab("import")}
          >
            Import a Plan
          </button>
        </nav>
      </header>

      {tab === "calendar" && (
        <>
          <div style={{ display: activeDayId ? "none" : "block" }}>
            <CalendarView
              onSelectDay={setActiveDayId}
              onNavigateToImport={() => setTab("import")}
              refreshSignal={calendarRefreshSignal}
            />
          </div>
          {activeDayId && (
            <WorkoutLogView
              dayId={activeDayId}
              onBack={() => {
                setActiveDayId(null);
                setCalendarRefreshSignal((n) => n + 1);
              }}
            />
          )}
        </>
      )}

      {tab === "goals" && <GoalsView />}

      {tab === "dashboard" && <DataDashboard />}

      {tab === "import" && (
        <>
          {importScreen.name === "upload" && (
            <>
              <FileUpload onParsed={(parsed) => setImportScreen({ name: "reviewing", parsed })} />
              <ManageImportedPlans />
            </>
          )}

          {importScreen.name === "reviewing" && (
            <ConfirmationScreen
              parsed={importScreen.parsed}
              onCancel={() => setImportScreen({ name: "upload" })}
              onImported={(planId, planName) => setImportScreen({ name: "imported", planId, planName })}
            />
          )}

          {importScreen.name === "imported" && (
            <ImportSummary
              planId={importScreen.planId}
              planName={importScreen.planName}
              onUploadAnother={() => setImportScreen({ name: "upload" })}
            />
          )}
        </>
      )}
    </main>
  );
}

export default App;
