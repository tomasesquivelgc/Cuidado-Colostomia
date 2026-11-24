export type InventoryItem = {
  id: string;
  name: string;
  quantity: number;
  minimumQuantity: number;
  unit: string;
  instructions: string;
};

export type MealSlot = 'desayuno' | 'almuerzo' | 'merienda' | 'cena';

export type MealEntry = {
  id: string;
  date: string;
  slot: MealSlot;
  description: string;
};

export type Medicine = {
  id: string;
  name: string;
  dose: string;
  times: string[];
  notes: string;
};

export type StoreMeta = {
  version: 1;
  initializedAt: string;
  lastCheckedAt?: string;
};
