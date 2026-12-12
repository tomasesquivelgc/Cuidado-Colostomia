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

export type MealEntry = {
  id: string;
  date: string;
  slot: MealSlot;
  description: string;
};

export type DoseTaken = {
  date: string;
  time: string;
  takenAt: string;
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
