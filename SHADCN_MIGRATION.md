# shadcn/ui migration — staged plan

Goal: move the hand-written CSS component layer onto shadcn/ui + Tailwind
**incrementally**, so `main` stays shippable (and Vercel-deployable) after every
phase. No phase leaves the app broken or half-styled.

## Why this is safe to do piecemeal

- shadcn components are **copied into the repo** (`src/components/ui/*`), not a
  dependency you're locked to. You migrate one call site at a time.
- Tailwind can run **alongside** the existing `App.css` / `index.css` as long as
  its CSS reset ("preflight") is disabled — utility classes only affect elements
  that opt in.
- The design tokens (`--bg`, `--accent`, `--radius-*`, …) already live in
  `index.css`. Tailwind's theme just points at those same CSS variables, so both
  systems render the identical Apple palette during the overlap.
- The data layer (Dexie / IndexedDB) is never touched. Zero risk to logged data.

## Ground rules for every phase

1. Branch off `main`, do the phase, `npm run build` + `npm run lint`, smoke-test
   the affected screens in the browser, merge to `main`, let Vercel deploy,
   verify production, then start the next phase.
2. **Keep the old CSS class until its last consumer is migrated.** Dead CSS is
   harmless; a missing style is a regression. Bulk-delete in the cleanup phase.
3. One component family per phase (all buttons, then all inputs, …) — not one
   screen at a time. This keeps the visual language consistent mid-migration.
4. If a swap can't reach visual + behavioural parity, the phase doesn't ship.
   Park it on the branch and move to the next independent phase.

## What stays hand-rolled (do NOT try to shadcn-ify)

| Thing | Why |
|---|---|
| `LineChart.tsx` (SVG chart) | No shadcn equivalent; it's bespoke and fine |
| Month grid layout (`.month-grid`) | Plain CSS grid; convert to Tailwind grid utilities *only* in cleanup, if at all |
| PWA service worker / `vite-plugin-pwa` | Unrelated |
| Excel parser (`src/lib/parser/*`) | Unrelated |
| Domain logic (`lifts.ts`, `tdee.ts`, Epley math) | Unrelated |

---

## Phase 0 — Foundation (no visible change)

Install and wire up Tailwind + the shadcn toolchain **without touching any
component**. When done, the app looks pixel-identical.

**Steps**

1. Install:
   ```
   npm i -D tailwindcss postcss autoprefixer tailwindcss-animate
   npm i class-variance-authority clsx tailwind-merge lucide-react
   npx tailwindcss init -p
   ```
2. `tailwind.config.js`:
   - `content: ["./index.html", "./src/**/*.{ts,tsx}"]`
   - **`corePlugins: { preflight: false }`** ← the critical line. Preflight would
     wipe the existing element styling in `index.css` / `App.css`.
   - `theme.extend.colors` maps to the existing variables, e.g.
     `bg: "var(--bg)", "bg-alt": "var(--bg-alt)", accent: "var(--accent)",
     "text-h": "var(--text-h)", border: "var(--border)"`, etc. Do the same for
     `borderRadius` (`sm/md/lg/sheet/pill` → `var(--radius-*)`) and `fontFamily`
     (`sans`/`display` → `var(--sans)` / `var(--display)`).
   - `plugins: [require("tailwindcss-animate")]`
3. New file `src/tailwind.css`:
   ```css
   @tailwind base;
   @tailwind components;
   @tailwind utilities;
   ```
   Import it in `src/main.tsx` **after** `App.css` so utility classes win the
   cascade when used. (With preflight off, `@tailwind base` is nearly empty.)
4. `src/lib/utils.ts`:
   ```ts
   import { clsx, type ClassValue } from "clsx";
   import { twMerge } from "tailwind-merge";
   export const cn = (...i: ClassValue[]) => twMerge(clsx(i));
   ```
5. Add the `@/` path alias (shadcn expects it):
   - `vite.config.ts`: `resolve: { alias: { "@": path.resolve(__dirname, "src") } }`
   - `tsconfig.app.json`: `"baseUrl": ".", "paths": { "@/*": ["src/*"] }`
6. `components.json` at the project root (from `npx shadcn@latest init`, choose:
   style "new-york", base color "neutral", CSS variables **yes**, `@/components`,
   `@/lib/utils`). Point its `tailwind.css` at `src/tailwind.css`.

**Acceptance:** `npm run build` passes; every screen visually unchanged; no new
console errors.

---

## Phase 1 — Add the primitives, restyled, but unused

Pull in the shadcn components and make their variants match the current Apple
look. Nothing imports them yet, so the running app is still unchanged.

**Steps**

1. `npx shadcn@latest add button input label select checkbox card badge dialog tabs`
   → lands in `src/components/ui/`.
2. Edit each `ui/*` file's Tailwind classes to reproduce the current design:
   - **`button.tsx`** — rebuild the `cva` variants to match today's grammar:
     - `default` → filled Action Blue pill (`= .primary`): `rounded-pill bg-accent text-white px-[22px] py-[11px] text-[17px] active:scale-[0.97]`
     - `toggle` → outline pill (`= .btn-toggle`), with a `data-[state=on]` /
       `aria-pressed` filled treatment
     - `sm` size → `= .btn-toggle--sm` (`px-[14px] py-[6px] text-[14px]`)
     - `icon` size → `= .btn-toggle--icon` (44×44 circle)
     - `link` → `= .link-button` (accent text, no chrome)
   - **`card.tsx`** — hairline border, `rounded-lg`, white bg, no shadow
     (`= .check-in-section` / `.exercise-log-card` / `.week-card`).
   - **`input.tsx` / `select.tsx`** — `rounded-sm border-border-strong`,
     focus ring in `--accent`, min-height 40 (`= .performed-row__input` etc).
   - **`badge.tsx`** — pill, `bg-accent/10 text-accent` default; `warn` variant.
   - **`dialog.tsx`** — the one soft shadow (`--shadow-raised`),
     `bg-black/40` overlay.
3. Keep `lucide-react` icons out for now (the app is deliberately icon-light);
   only introduce icons where they clearly help (e.g. the `Close` control).

**Acceptance:** app unchanged; `src/components/ui/*` renders correctly in
isolation (spin up a scratch route or Storybook-free test page if useful).

---

## Phase 2 — Migrate all buttons

Highest coverage, lowest risk. Every `<button>` in the feature components.

**Files (roughly in dependency order):**
`WorkoutLogView`, `ExerciseLogCard`, `CalendarView` (toolbar, day sheet,
`DayWorkoutDetail`), `GoalsView`, `DataDashboard` (metric toggles),
`DailyCheckIn`, `DailyFoodLog`, `RecipeManager`, `RecipeBuilder`, `FoodSearch`,
`PlanStartingMaxes`, `IndependentOneRepMaxTests`, `ManageImportedPlans`,
`NutritionView`, `ConfirmationScreen`, `FileUpload`, `ImportSummary`,
`FlaggedBlockCard`, `DayCard`, `WeekCard`.

**Mapping:**
| Today | shadcn |
|---|---|
| `<button className="primary">` | `<Button>` |
| `<button className="btn-toggle" aria-pressed>` | `<Button variant="toggle" aria-pressed>` |
| `<button className="btn-toggle btn-toggle--sm">` | `<Button variant="toggle" size="sm">` |
| `<button className="btn-toggle btn-toggle--icon">` | `<Button variant="toggle" size="icon">` |
| `<button className="link-button">` | `<Button variant="link">` |
| bare `<button>` (secondary) | `<Button variant="outline" size="sm">` |

Leave `button {}` / `.primary` / `.btn-toggle*` / `.link-button` rules in
`App.css` untouched this phase (nothing else breaks, and half-migrated screens
still look right).

**Acceptance:** every screen's buttons look and behave identically — including
the toolbar `+` circle, the Trends toggle fill state, `Log this workout`,
`Mark workout complete`.

---

## Phase 3 — Migrate inputs, labels, checkboxes, selects

**Behaviour change to watch:** shadcn `Select` is Radix (custom listbox), not a
native `<select>`. Test every one:
- `DayCard` training/rest kind picker
- `ExerciseLogCard` set-type + training-max/lift picker
- `GoalsView` TDEE sex + activity-level selects
- `FoodSearch` unit-row select

Native `<select>` on iOS gives the wheel picker; Radix gives a popover. For a
phone-first PWA, decide per-select whether that's an improvement. It's fine to
**keep some selects native** and only migrate `<input>` / `<Label>` /
`<Checkbox>` this phase, deferring `Select` to its own phase.

**Acceptance:** all forms submit the same values; number inputs, date inputs,
the recipe macro grid, weekday pickers all work.

---

## Phase 4 — The day sheet → `Drawer`

The hand-rolled `.day-sheet-backdrop` + pointer-drag-to-dismiss in
`CalendarView.tsx`. Riskiest single swap.

**Steps**

1. `npx shadcn@latest add drawer` (pulls in `vaul`, which has drag-to-dismiss
   built in — closer to current behaviour than `Sheet`).
2. Replace the backdrop/handle/`handleSheetDrag*` logic with `<Drawer>` /
   `<DrawerContent>`. Keep `DayDetail` / `DayWorkoutDetail` contents as-is.
3. Re-verify:
   - open on tap, close on backdrop tap, close on drag-down past threshold
   - inner scroll (the sheet content scrolls, the drag handle doesn't hijack it)
   - iOS safe-area padding at the bottom in standalone PWA mode
   - the `>=700px` centered-modal breakpoint (may become a plain `Dialog` on
     desktop, `Drawer` on mobile — conditional render is fine)

**Acceptance:** parity on all of the above on a real iPhone in the installed PWA.

---

## Phase 5 — Tabs

- `NutritionView` sub-nav (`Log` / `Recipes`)
- Main app nav in `App.tsx` (`Calendar` / `Goals` / `Trends` / `Import a Plan`)
- `ConfirmationScreen` `.sheet-tabs`

→ shadcn `Tabs`. These are visually simple (pill-style active state already
matches `TabsTrigger` with a variant tweak).

**Acceptance:** navigation and the active-tab indicator work everywhere.

---

## Phase 6 — Cards, badges, panels

- `.check-in-section`, `.exercise-log-card`, `.week-card`, `.goal-card`,
  `.calendar-view__panel`, `.daily-totals`, `.recipe-form`, `.independent-tests`
  → `<Card>` / `<CardHeader>` / `<CardContent>`
- `.badge`, `.badge--warn`, `.badge--completed`, etc → `<Badge variant>`
- `.dropzone`, `.overlap-warning`, `.flagged-block` → `<Card>` + utility classes
  or a small `<Alert>` (`npx shadcn add alert`)

**Acceptance:** every card surface unchanged; badges unchanged.

---

## Phase 7 — Cleanup

Now that every consumer is migrated:

1. Delete the dead rules from `App.css` — this is the big payoff; the file should
   shrink to just: month-grid, line-chart, day-detail layout glue, and a handful
   of one-offs.
2. Keep `index.css` (the token `:root` block + the minimal element defaults).
3. Decide about **preflight**: you can now turn it back on
   (`corePlugins: { preflight: true }`) for a cleaner baseline — but first audit
   the remaining hand-written CSS (calendar grid, chart, `h1..h4` sizing) since
   preflight zeroes heading margins and list styles. Easiest: leave preflight
   **off** permanently; it's not required and avoids a regression sweep.
4. Remove any now-unused CSS custom properties.
5. `npm run build`, full manual smoke test, ship.

---

## Rollback

Every phase is one squashed commit on `main`. If a deployed phase misbehaves,
`git revert <sha>` and push — Vercel redeploys the previous state, and because no
phase touches Dexie/IndexedDB, logged data is unaffected either way.

## Rough effort per phase

| Phase | Size |
|---|---|
| 0 Foundation | S — config only |
| 1 Primitives | M — the design-system re-expression lives here |
| 2 Buttons | M — many files, mechanical |
| 3 Inputs | S–M |
| 4 Day sheet | M — needs device testing |
| 5 Tabs | S |
| 6 Cards | M — many files, mechanical |
| 7 Cleanup | S–M |
