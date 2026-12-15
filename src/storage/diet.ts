import { emptySuggestions, isDateKey, planError } from '../care/diet';
import { createId } from '../id';
import type {
  DietPlan,
  DietPlanKind,
  MealEntry,
  MealFeeling,
  MealSlot,
  StoolNote,
  WatchedFood,
  WatchedFoodReason,
  WatchedFoodStatus,
} from '../types';
import { readJson, StorageError, writeCollection, writeJson } from './localStore';
import { listMeals, saveMeals, StorageKeys } from './records';

const SLOTS = new Set<MealSlot>(['desayuno', 'almuerzo', 'merienda', 'cena']);
const KINDS = new Set<DietPlanKind>(['balanceada', 'baja-fibra', 'personalizado']);
const STOOL = new Set<StoolNote>(['mas-duras', 'habituales', 'mas-liquidas', 'no-anoto']);
const REASONS = new Set<WatchedFoodReason>(['gas', 'olor', 'heces-liquidas', 'estrenimiento', 'masticar', 'otro']);
const STATUSES = new Set<WatchedFoodStatus>(['en-prueba', 'lo-tolera', 'preferir-evitar']);

function cleanText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function normalizeFeeling(value: unknown): MealFeeling | undefined {
  if (!value || typeof value !== 'object') {
    return undefined;
  }
  const raw = value as Partial<MealFeeling>;
  const feeling: MealFeeling = {};
  if (typeof raw.stool === 'string' && STOOL.has(raw.stool)) {
    feeling.stool = raw.stool;
  }
  if (raw.gas === true) {
    feeling.gas = true;
  }
  if (raw.odor === true) {
    feeling.odor = true;
  }
  if (raw.discomfort === true) {
    feeling.discomfort = true;
  }
  const note = cleanText(raw.note);
  if (note) {
    feeling.note = note;
  }
  return Object.keys(feeling).length > 0 ? feeling : undefined;
}

export function normalizeMealEntry(value: unknown): MealEntry | null {
  if (!value || typeof value !== 'object') {
    return null;
  }
  const raw = value as Partial<MealEntry>;
  if (typeof raw.id !== 'string' || !raw.id) {
    return null;
  }
  if (typeof raw.date !== 'string' || !isDateKey(raw.date)) {
    return null;
  }
  if (typeof raw.slot !== 'string' || !SLOTS.has(raw.slot)) {
    return null;
  }
  const description = cleanText(raw.description);
  if (!description) {
    return null;
  }
  const feeling = normalizeFeeling(raw.feeling);
  return {
    id: raw.id,
    date: raw.date,
    slot: raw.slot,
    description,
    ...(feeling ? { feeling } : {}),
  };
}

export function normalizeDietPlan(value: unknown): DietPlan | null {
  if (!value || typeof value !== 'object') {
    return null;
  }
  const raw = value as Partial<DietPlan>;
  if (typeof raw.kind !== 'string' || !KINDS.has(raw.kind)) {
    return null;
  }
  if (typeof raw.startedOn !== 'string' || !isDateKey(raw.startedOn)) {
    return null;
  }
  const suggestions = emptySuggestions();
  const rawSuggestions = raw.suggestions;
  if (rawSuggestions && typeof rawSuggestions === 'object') {
    for (const slot of SLOTS) {
      suggestions[slot] = cleanText(rawSuggestions[slot]);
    }
  }
  const plan: DietPlan = {
    kind: raw.kind,
    startedOn: raw.startedOn,
    nutritionistNote: cleanText(raw.nutritionistNote),
    suggestions,
  };
  if (raw.kind === 'baja-fibra' && typeof raw.reviewOn === 'string') {
    plan.reviewOn = raw.reviewOn;
  }
  return planError(plan) ? null : plan;
}

export function normalizeWatchedFood(value: unknown): WatchedFood | null {
  if (!value || typeof value !== 'object') {
    return null;
  }
  const raw = value as Partial<WatchedFood>;
  if (typeof raw.id !== 'string' || !raw.id) {
    return null;
  }
  const name = cleanText(raw.name);
  if (!name) {
    return null;
  }
  if (typeof raw.reason !== 'string' || !REASONS.has(raw.reason)) {
    return null;
  }
  if (typeof raw.status !== 'string' || !STATUSES.has(raw.status)) {
    return null;
  }
  return {
    id: raw.id,
    name,
    reason: raw.reason,
    status: raw.status,
    note: cleanText(raw.note),
  };
}

export async function readDietPlan(): Promise<DietPlan | null> {
  const raw = await readJson<unknown>(StorageKeys.dietPlan);
  if (raw == null) {
    return null;
  }
  const plan = normalizeDietPlan(raw);
  if (!plan) {
    throw new StorageError('El plan de comidas guardado no se pudo leer.');
  }
  return plan;
}

export async function writeDietPlan(plan: DietPlan): Promise<void> {
  const problem = planError(plan);
  if (problem) {
    throw new StorageError(problem);
  }
  const stored: DietPlan = {
    kind: plan.kind,
    startedOn: plan.startedOn,
    nutritionistNote: plan.nutritionistNote.trim(),
    suggestions: {
      desayuno: plan.suggestions.desayuno.trim(),
      almuerzo: plan.suggestions.almuerzo.trim(),
      merienda: plan.suggestions.merienda.trim(),
      cena: plan.suggestions.cena.trim(),
    },
  };
  if (plan.kind === 'baja-fibra' && plan.reviewOn) {
    stored.reviewOn = plan.reviewOn;
  }
  await writeJson(StorageKeys.dietPlan, stored);
}

export async function readMeals(): Promise<MealEntry[]> {
  const raw = await listMeals();
  return raw.flatMap((entry) => {
    const meal = normalizeMealEntry(entry);
    return meal ? [meal] : [];
  });
}

export async function upsertMeal(entry: MealEntry): Promise<void> {
  const meal = normalizeMealEntry(entry);
  if (!meal) {
    throw new StorageError('Escribí qué comiste.');
  }
  const meals = await readMeals();
  const index = meals.findIndex((item) => item.id === meal.id);
  const next = index >= 0 ? meals.map((item, itemIndex) => (itemIndex === index ? meal : item)) : [...meals, meal];
  await saveMeals(next);
}

export async function deleteMeal(id: string): Promise<void> {
  const meals = await readMeals();
  await saveMeals(meals.filter((meal) => meal.id !== id));
}

export async function readWatchedFoods(): Promise<WatchedFood[]> {
  const raw = await readJson<unknown>(StorageKeys.watchedFoods);
  if (raw == null) {
    return [];
  }
  if (!Array.isArray(raw)) {
    throw new StorageError('La lista de alimentos no se pudo leer.');
  }
  return raw.flatMap((entry) => {
    const food = normalizeWatchedFood(entry);
    return food ? [food] : [];
  });
}

export async function upsertWatchedFood(food: WatchedFood): Promise<void> {
  const stored = normalizeWatchedFood(food);
  if (!stored) {
    throw new StorageError('Escribí el alimento y elegí un motivo.');
  }
  const foods = await readWatchedFoods();
  const index = foods.findIndex((item) => item.id === stored.id);
  const next = index >= 0 ? foods.map((item, itemIndex) => (itemIndex === index ? stored : item)) : [...foods, stored];
  await writeCollection(StorageKeys.watchedFoods, next);
}

export async function deleteWatchedFood(id: string): Promise<void> {
  const foods = await readWatchedFoods();
  await writeCollection(
    StorageKeys.watchedFoods,
    foods.filter((food) => food.id !== id),
  );
}

export function newId(): string {
  return createId();
}
