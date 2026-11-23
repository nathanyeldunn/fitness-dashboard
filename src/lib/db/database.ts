import Dexie, { type Table } from "dexie";
import type {
  BodyGoalHistoryRecord,
  BodyWeightEntryRecord,
  CalendarDayRecord,
  CalendarSettingsRecord,
  CustomExerciseRecord,
  CustomFoodRecord,
  CustomWorkoutRecord,
  DayRecord,
  ExerciseRecord,
  FoodLogEntryRecord,
  FoodMatchRecord,
  GoalSettingsRecord,
  HomeLayoutRecord,
  ManualRestDayRecord,
  NutritionSettingsRecord,
  PerformedSetRecord,
  PlanRecord,
  PlanScheduleRecord,
  PlanStartingMaxRecord,
  ProgressionSettingRecord,
  ExerciseMuscleTagRecord,
  RecipeIngredientRecord,
  RecoveryEntryRecord,
  RecipeRecord,
  SleepEntryRecord,
  SupplementLogEntryRecord,
  SupplementRecord,
  TemplateExerciseRecord,
  CustomPlanRecord,
  TrainingMaxRecord,
  UsdaFoodCacheRecord,
  WaterLogEntryRecord,
  WeekRecord,
  WorkoutTemplateRecord,
} from "./schema";

export class FitnessDashboardDB extends Dexie {
  plans!: Table<PlanRecord, string>;
  weeks!: Table<WeekRecord, string>;
  days!: Table<DayRecord, string>;
  exercises!: Table<ExerciseRecord, string>;
  performedSets!: Table<PerformedSetRecord, string>;
  trainingMaxes!: Table<TrainingMaxRecord, string>;
  planStartingMaxes!: Table<PlanStartingMaxRecord, string>;
  planSchedules!: Table<PlanScheduleRecord, string>;
  calendarDays!: Table<CalendarDayRecord, string>;
  calendarSettings!: Table<CalendarSettingsRecord, string>;
  recipes!: Table<RecipeRecord, string>;
  recipeIngredients!: Table<RecipeIngredientRecord, string>;
  foodLogEntries!: Table<FoodLogEntryRecord, string>;
  nutritionSettings!: Table<NutritionSettingsRecord, string>;
  bodyWeightEntries!: Table<BodyWeightEntryRecord, string>;
  supplements!: Table<SupplementRecord, string>;
  supplementLogEntries!: Table<SupplementLogEntryRecord, string>;
  waterLogEntries!: Table<WaterLogEntryRecord, string>;
  goalSettings!: Table<GoalSettingsRecord, string>;
  manualRestDays!: Table<ManualRestDayRecord, string>;
  customWorkouts!: Table<CustomWorkoutRecord, string>;
  customExercises!: Table<CustomExerciseRecord, string>;
  usdaFoods!: Table<UsdaFoodCacheRecord, string>;
  workoutTemplates!: Table<WorkoutTemplateRecord, string>;
  templateExercises!: Table<TemplateExerciseRecord, string>;
  customPlans!: Table<CustomPlanRecord, string>;
  customFoods!: Table<CustomFoodRecord, string>;
  foodMatches!: Table<FoodMatchRecord, string>;
  progressionSettings!: Table<ProgressionSettingRecord, string>;
  exerciseMuscleTags!: Table<ExerciseMuscleTagRecord, string>;
  homeLayout!: Table<HomeLayoutRecord, string>;
  sleepEntries!: Table<SleepEntryRecord, string>;
  recoveryEntries!: Table<RecoveryEntryRecord, string>;
  bodyGoalHistory!: Table<BodyGoalHistoryRecord, string>;

  constructor() {
    super("fitness-dashboard");
    this.version(1).stores({
      plans: "id, name, importedAt",
      weeks: "id, planId, order",
      days: "id, planId, weekId, order, kind",
      exercises: "id, dayId, order",
    });
    this.version(2).stores({
      plans: "id, name, importedAt",
      weeks: "id, planId, order",
      days: "id, planId, weekId, order, kind",
      exercises: "id, dayId, order",
      performedSets: "id, exerciseId, [exerciseId+setNumber]",
    });
    this.version(3).stores({
      plans: "id, name, importedAt",
      weeks: "id, planId, order",
      days: "id, planId, weekId, order, kind",
      exercises: "id, dayId, order",
      performedSets: "id, exerciseId, [exerciseId+setNumber]",
      trainingMaxes: "id, lift, createdAt",
      planStartingMaxes: "id, planId, [planId+lift]",
    });
    this.version(4).stores({
      plans: "id, name, importedAt",
      weeks: "id, planId, order",
      days: "id, planId, weekId, order, kind",
      exercises: "id, dayId, order",
      performedSets: "id, exerciseId, [exerciseId+setNumber]",
      trainingMaxes: "id, lift, createdAt",
      planStartingMaxes: "id, planId, [planId+lift]",
      planSchedules: "id, planId, order",
      calendarDays: "id, planScheduleId, dayId, scheduledDate, status",
      calendarSettings: "id",
    });
    // Unique compound indexes on performedSets/planStartingMaxes so a rapid
    // double-submit (e.g. a double-click before a save's promise resolves)
    // fails loudly with a constraint error instead of silently writing a
    // duplicate row for the same [exerciseId+setNumber] or [planId+lift].
    this.version(5).stores({
      plans: "id, name, importedAt",
      weeks: "id, planId, order",
      days: "id, planId, weekId, order, kind",
      exercises: "id, dayId, order",
      performedSets: "id, exerciseId, &[exerciseId+setNumber]",
      trainingMaxes: "id, lift, createdAt",
      planStartingMaxes: "id, planId, &[planId+lift]",
      planSchedules: "id, planId, order",
      calendarDays: "id, planScheduleId, dayId, scheduledDate, status",
      calendarSettings: "id",
    });
    this.version(6).stores({
      plans: "id, name, importedAt",
      weeks: "id, planId, order",
      days: "id, planId, weekId, order, kind",
      exercises: "id, dayId, order",
      performedSets: "id, exerciseId, &[exerciseId+setNumber]",
      trainingMaxes: "id, lift, createdAt",
      planStartingMaxes: "id, planId, &[planId+lift]",
      planSchedules: "id, planId, order",
      calendarDays: "id, planScheduleId, dayId, scheduledDate, status",
      calendarSettings: "id",
      recipes: "id, name, createdAt",
      foodLogEntries: "id, recipeId, loggedDate, loggedAt",
    });
    this.version(7).stores({
      plans: "id, name, importedAt",
      weeks: "id, planId, order",
      days: "id, planId, weekId, order, kind",
      exercises: "id, dayId, order",
      performedSets: "id, exerciseId, &[exerciseId+setNumber]",
      trainingMaxes: "id, lift, createdAt",
      planStartingMaxes: "id, planId, &[planId+lift]",
      planSchedules: "id, planId, order",
      calendarDays: "id, planScheduleId, dayId, scheduledDate, status",
      calendarSettings: "id",
      recipes: "id, name, createdAt",
      foodLogEntries: "id, recipeId, loggedDate, loggedAt",
      nutritionSettings: "id",
    });
    this.version(8).stores({
      plans: "id, name, importedAt",
      weeks: "id, planId, order",
      days: "id, planId, weekId, order, kind",
      exercises: "id, dayId, order",
      performedSets: "id, exerciseId, &[exerciseId+setNumber]",
      trainingMaxes: "id, lift, createdAt",
      planStartingMaxes: "id, planId, &[planId+lift]",
      planSchedules: "id, planId, order",
      calendarDays: "id, planScheduleId, dayId, scheduledDate, status",
      calendarSettings: "id",
      recipes: "id, name, createdAt",
      recipeIngredients: "id, recipeId, sortOrder",
      foodLogEntries: "id, recipeId, loggedDate, loggedAt",
      nutritionSettings: "id",
    });
    this.version(9).stores({
      plans: "id, name, importedAt",
      weeks: "id, planId, order",
      days: "id, planId, weekId, order, kind",
      exercises: "id, dayId, order",
      performedSets: "id, exerciseId, &[exerciseId+setNumber]",
      trainingMaxes: "id, lift, createdAt",
      planStartingMaxes: "id, planId, &[planId+lift]",
      planSchedules: "id, planId, order",
      calendarDays: "id, planScheduleId, dayId, scheduledDate, status",
      calendarSettings: "id",
      recipes: "id, name, createdAt",
      recipeIngredients: "id, recipeId, sortOrder",
      foodLogEntries: "id, recipeId, loggedDate, loggedAt",
      nutritionSettings: "id",
      bodyWeightEntries: "id",
      supplements: "id, order",
      supplementLogs: "id",
    });
    this.version(10).stores({
      plans: "id, name, importedAt",
      weeks: "id, planId, order",
      days: "id, planId, weekId, order, kind",
      exercises: "id, dayId, order",
      performedSets: "id, exerciseId, &[exerciseId+setNumber]",
      trainingMaxes: "id, lift, createdAt",
      planStartingMaxes: "id, planId, &[planId+lift]",
      planSchedules: "id, planId, order",
      calendarDays: "id, planScheduleId, dayId, scheduledDate, status",
      calendarSettings: "id",
      recipes: "id, name, createdAt",
      recipeIngredients: "id, recipeId, sortOrder",
      foodLogEntries: "id, recipeId, loggedDate, loggedAt",
      nutritionSettings: "id",
      bodyWeightEntries: "id",
      supplements: "id, order",
      supplementLogs: "id",
      waterLogEntries: "id",
      goalSettings: "id",
    });
    // Manual per-date rest markers, hand-built workouts, and their exercises.
    // Custom workouts are uniquely keyed by date (&date) — one per day; a rapid
    // double-create then fails loudly instead of writing a duplicate.
    this.version(11).stores({
      plans: "id, name, importedAt",
      weeks: "id, planId, order",
      days: "id, planId, weekId, order, kind",
      exercises: "id, dayId, order",
      performedSets: "id, exerciseId, &[exerciseId+setNumber]",
      trainingMaxes: "id, lift, createdAt",
      planStartingMaxes: "id, planId, &[planId+lift]",
      planSchedules: "id, planId, order",
      calendarDays: "id, planScheduleId, dayId, scheduledDate, status",
      calendarSettings: "id",
      recipes: "id, name, createdAt",
      recipeIngredients: "id, recipeId, sortOrder",
      foodLogEntries: "id, recipeId, loggedDate, loggedAt",
      nutritionSettings: "id",
      bodyWeightEntries: "id",
      supplements: "id, order",
      supplementLogs: "id",
      waterLogEntries: "id",
      goalSettings: "id",
      manualRestDays: "id, date",
      customWorkouts: "id, &date, status",
      customExercises: "id, customWorkoutId, order",
    });
    // Supplements move from a single daily "took it / skipped these" record to
    // an itemized log (one row per logged dose, mirroring foodLogEntries) so a
    // day can hold several separate supplement entries the way meals can.
    // supplementLogs never shipped with real user data, so it's dropped
    // outright rather than migrated.
    this.version(12).stores({
      plans: "id, name, importedAt",
      weeks: "id, planId, order",
      days: "id, planId, weekId, order, kind",
      exercises: "id, dayId, order",
      performedSets: "id, exerciseId, &[exerciseId+setNumber]",
      trainingMaxes: "id, lift, createdAt",
      planStartingMaxes: "id, planId, &[planId+lift]",
      planSchedules: "id, planId, order",
      calendarDays: "id, planScheduleId, dayId, scheduledDate, status",
      calendarSettings: "id",
      recipes: "id, name, createdAt",
      recipeIngredients: "id, recipeId, sortOrder",
      foodLogEntries: "id, recipeId, loggedDate, loggedAt",
      nutritionSettings: "id",
      bodyWeightEntries: "id",
      supplements: "id, order",
      supplementLogs: null,
      supplementLogEntries: "id, supplementId, loggedDate, loggedAt",
      waterLogEntries: "id",
      goalSettings: "id",
      manualRestDays: "id, date",
      customWorkouts: "id, &date, status",
      customExercises: "id, customWorkoutId, order",
    });
    // Adds the USDA full-detail cache (keyed by FDC id). Purely additive.
    this.version(13).stores({
      usdaFoods: "id, fetchedAt",
    });
    // Saved workout templates. Purely additive.
    this.version(14).stores({
      workoutTemplates: "id, createdAt",
      templateExercises: "id, templateId, order",
    });
    // User-built plan blueprints (the plan itself lives in plans/weeks/days/exercises). Purely additive.
    this.version(15).stores({
      customPlans: "id, planId, updatedAt",
    });
    // Hand-entered foods and confirmed search-phrase -> food matches. Purely additive.
    this.version(16).stores({
      customFoods: "id, name",
      foodMatches: "key",
    });
    // Auto-progression settings (global increment + per-exercise method). Purely additive.
    this.version(17).stores({
      progressionSettings: "id",
    });
    // User-confirmed exercise -> muscle group tags (body map). Purely additive.
    this.version(18).stores({
      exerciseMuscleTags: "key",
    });
    // Home tab widget layout (singleton record). Purely additive.
    this.version(19).stores({
      homeLayout: "id",
    });
    // Daily Status inputs: sleep (keyed by wake date), cardio/sauna minutes, dated body-goal history. Purely additive.
    this.version(20).stores({
      sleepEntries: "id, wakeDate",
      recoveryEntries: "id, loggedDate, kind",
      bodyGoalHistory: "id",
    });
  }
}

export const db = new FitnessDashboardDB();

// Ask the browser to treat this origin's storage as persistent, so IndexedDB
// isn't subject to the default best-effort eviction policy (which can clear
// a whole origin's data, e.g. under storage pressure or in some ephemeral
// browser profiles). Best-effort itself: not every browser implements this
// API, and granting it is the browser's call, not something a page can force.
if (typeof navigator !== "undefined" && navigator.storage?.persist) {
  void navigator.storage.persist();
}
