import type { InventoryItem, MealEntry, Medicine, StoreMeta } from '../types';
import { readCollection, readJson, StorageError, writeCollection, writeJson } from './localStore';

export const StorageKeys = {
  meta: 'meta',
  inventory: 'inventory',
  meals: 'meals',
  medicines: 'medicines',
} as const;

const collectionKeys = [StorageKeys.inventory, StorageKeys.meals, StorageKeys.medicines];

export async function ensureStore(): Promise<StoreMeta> {
  const existing = await readJson<StoreMeta>(StorageKeys.meta);
  const meta: StoreMeta =
    existing?.version === 1 && existing.initializedAt
      ? existing
      : { version: 1, initializedAt: new Date().toISOString() };

  if (!existing) {
    await writeJson(StorageKeys.meta, meta);
  }

  await Promise.all(
    collectionKeys.map(async (key) => {
      const current = await readJson<unknown>(key);
      if (current == null) {
        await writeJson(key, []);
      }
    }),
  );

  return meta;
}

export function listInventory(): Promise<InventoryItem[]> {
  return readCollection<InventoryItem>(StorageKeys.inventory);
}

export function saveInventory(items: InventoryItem[]): Promise<void> {
  return writeCollection(StorageKeys.inventory, items);
}

export function listMeals(): Promise<MealEntry[]> {
  return readCollection<MealEntry>(StorageKeys.meals);
}

export function saveMeals(items: MealEntry[]): Promise<void> {
  return writeCollection(StorageKeys.meals, items);
}

export function listMedicines(): Promise<Medicine[]> {
  return readCollection<Medicine>(StorageKeys.medicines);
}

export function saveMedicines(items: Medicine[]): Promise<void> {
  return writeCollection(StorageKeys.medicines, items);
}

export async function recordStorageCheck(): Promise<StoreMeta> {
  const meta = await ensureStore();
  const next: StoreMeta = { ...meta, lastCheckedAt: new Date().toISOString() };
  await writeJson(StorageKeys.meta, next);

  const saved = await readJson<StoreMeta>(StorageKeys.meta);
  if (!saved?.lastCheckedAt) {
    throw new StorageError('No se pudo leer la comprobación recién guardada.');
  }
  return saved;
}
