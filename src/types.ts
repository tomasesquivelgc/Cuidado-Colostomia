export type WeekdayId = 'lun' | 'mar' | 'mie' | 'jue' | 'vie' | 'sab' | 'dom';

export type InventoryItem = {
  id: string;
  name: string;
  quantity: number;
  minimumQuantity: number;
  unit: string;
  instructions: string;
  medicineId?: string;
};

export type MealSlot = 'desayuno' | 'almuerzo' | 'merienda' | 'cena';

export type StoolNote = 'mas-duras' | 'habituales' | 'mas-liquidas' | 'no-anoto';

export type MealFeeling = {
  stool?: StoolNote;
  gas?: boolean;
  odor?: boolean;
  discomfort?: boolean;
  note?: string;
};

export type MealEntry = {
  id: string;
  date: string;
  slot: MealSlot;
  description: string;
  feeling?: MealFeeling;
};

export type DietPlanKind = 'balanceada' | 'baja-fibra' | 'personalizado';

export type DietPlan = {
  kind: DietPlanKind;
  startedOn: string;
  reviewOn?: string;
  nutritionistNote: string;
  suggestions: Record<MealSlot, string>;
};

export type WatchedFoodReason = 'gas' | 'olor' | 'heces-liquidas' | 'estrenimiento' | 'masticar' | 'otro';

export type WatchedFoodStatus = 'en-prueba' | 'lo-tolera' | 'preferir-evitar';

export type WatchedFood = {
  id: string;
  name: string;
  reason: WatchedFoodReason;
  status: WatchedFoodStatus;
  note: string;
};

export type DoseTaken = {
  date: string;
  time: string;
  takenAt: string;
  quantity?: number;
};

export type Medicine = {
  id: string;
  name: string;
  dose: string;
  times: string[];
  notes: string;
  doseQuantity: number;
  unit: string;
  everyDay: boolean;
  weekdays: WeekdayId[];
  inventoryItemId: string;
  notificationIds: string[];
  dosesTaken?: DoseTaken[];
};

export type StoreMeta = {
  version: 1;
  initializedAt: string;
  lastCheckedAt?: string;
  lastBagChangeAt?: string;
  inventorySeeded?: boolean;
  lastBagUsage?: Record<string, number>;
};
