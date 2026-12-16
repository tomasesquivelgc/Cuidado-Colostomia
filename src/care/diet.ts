import { localDateKey } from './doses';
import type { DietPlan, DietPlanKind, MealSlot, WatchedFoodReason, WatchedFoodStatus } from '../types';

export const MEAL_SLOTS: { id: MealSlot; label: string }[] = [
  { id: 'desayuno', label: 'Desayuno' },
  { id: 'almuerzo', label: 'Almuerzo' },
  { id: 'merienda', label: 'Merienda' },
  { id: 'cena', label: 'Cena' },
];

export const DIET_DISCLAIMER =
  'Esta sección no reemplaza a tu nutricionista ni a tu equipo de salud. El plan lo indica tu profesional. La app solo ayuda a recordarlo y a anotar comidas. No diagnostica intolerancias, deshidratación ni obstrucción. Cada colostomía es distinta. Si el débito cambia mucho, hay dolor fuerte, vómitos, fiebre, mareos o orinás muy poco, consultá a tu equipo. En una urgencia, acudí a emergencias.';

export const WATCHED_FOOD_NOTE =
  'Probalos de a uno, en poca cantidad y bien masticados. Si molestan, comentáselo a tu nutricionista antes de sacarlos para siempre.';

export const PLAN_COPY: Record<DietPlanKind, { title: string; warning: string }> = {
  balanceada: {
    title: 'Balanceada',
    warning:
      'Base habitual después de la adaptación. Tu nutricionista ajusta porciones y excepciones. No es una dieta especial de colostomía.',
  },
  'baja-fibra': {
    title: 'Baja en fibra y blanda',
    warning:
      'Suele usarse unas semanas después de la cirugía, o el tiempo que indique tu equipo si las heces están muy líquidas o hay quimio o radioterapia. No es para siempre. Al llegar la fecha, confirmá con tu nutricionista. La app no cambia el plan sola.',
  },
  personalizado: {
    title: 'Plan personalizado',
    warning: 'Este plan lo escribió tu nutricionista. La app no lo completa.',
  },
};

export const FOOD_REASONS: { id: WatchedFoodReason; label: string }[] = [
  { id: 'gas', label: 'Gas' },
  { id: 'olor', label: 'Olor' },
  { id: 'heces-liquidas', label: 'Heces líquidas' },
  { id: 'estrenimiento', label: 'Estreñimiento' },
  { id: 'masticar', label: 'Masticar con cuidado' },
  { id: 'otro', label: 'Otro' },
];

export const FOOD_STATUSES: { id: WatchedFoodStatus; label: string }[] = [
  { id: 'en-prueba', label: 'En prueba' },
  { id: 'lo-tolera', label: 'Lo tolera' },
  { id: 'preferir-evitar', label: 'Preferir evitar por ahora' },
];

export function emptySuggestions(): Record<MealSlot, string> {
  return { desayuno: '', almuerzo: '', merienda: '', cena: '' };
}

export function blankDietPlan(today = localDateKey(new Date())): DietPlan {
  return {
    kind: 'balanceada',
    startedOn: today,
    nutritionistNote: '',
    suggestions: emptySuggestions(),
  };
}

export function isDateKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

export function shiftDateKey(key: string, days: number): string {
  const [year, month, day] = key.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() + days);
  return localDateKey(date);
}

export function formatDateTitle(key: string): string {
  const [year, month, day] = key.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  const label = date.toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'short' });
  return label.charAt(0).toLocaleUpperCase('es') + label.slice(1);
}

export function planError(plan: DietPlan): string | null {
  if (plan.kind !== 'balanceada' && plan.kind !== 'baja-fibra' && plan.kind !== 'personalizado') {
    return 'Elegí un tipo de plan.';
  }
  if (!isDateKey(plan.startedOn)) {
    return 'La fecha de inicio tiene que ser aaaa-mm-dd.';
  }
  if (plan.kind === 'baja-fibra') {
    if (!plan.reviewOn || !isDateKey(plan.reviewOn)) {
      return 'La dieta baja en fibra necesita una fecha de revisión (aaaa-mm-dd).';
    }
    if (plan.reviewOn < plan.startedOn) {
      return 'La fecha de revisión tiene que ser igual o posterior al inicio.';
    }
  }
  return null;
}

export function reviewIsDue(plan: DietPlan, today: string): boolean {
  return plan.kind === 'baja-fibra' && typeof plan.reviewOn === 'string' && isDateKey(plan.reviewOn) && plan.reviewOn <= today;
}

export function reasonLabel(reason: WatchedFoodReason): string {
  return FOOD_REASONS.find((item) => item.id === reason)?.label ?? 'Otro';
}

export function statusLabel(status: WatchedFoodStatus): string {
  return FOOD_STATUSES.find((item) => item.id === status)?.label ?? 'En prueba';
}
