import { deductedQuantity, localDateKey, UNDO_WINDOW_MS } from '../care/doses';
import { bagChangeStockError, bagSupplies } from '../care/stock';
import { createId } from '../id';
import { parseClock, orderedWeekdays, uniqueSortedTimes } from '../time/schedule';
import type { DoseTaken, InventoryItem, MealEntry, Medicine, StoreMeta, WeekdayId } from '../types';
import { readCollection, readJson, StorageError, writeCollection, writeJson } from './localStore';

export const StorageKeys = {
  meta: 'meta',
  inventory: 'inventory',
  meals: 'meals',
  medicines: 'medicines',
  watchedFoods: 'watchedFoods',
  dietPlan: 'dietPlan',
} as const;

const collectionKeys = [StorageKeys.inventory, StorageKeys.meals, StorageKeys.medicines, StorageKeys.watchedFoods];

const PRESET_INVENTORY: { name: string; unit: string }[] = [
  { name: 'Bolsas de colostomía', unit: 'unidad' },
  { name: 'Guantes', unit: 'par' },
  { name: 'Gasas', unit: 'unidad' },
  { name: 'Estopa', unit: 'unidad' },
  { name: 'Jabón blanco', unit: 'unidad' },
  { name: 'Polvo de colostomía', unit: 'unidad' },
  { name: 'Discos', unit: 'unidad' },
  { name: 'Pasta para relleno', unit: 'unidad' },
];

const WEEKDAY_IDS = new Set<WeekdayId>(['lun', 'mar', 'mie', 'jue', 'vie', 'sab', 'dom']);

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

function nonNegativeInteger(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.trunc(value));
}

function sanitizeItem(item: InventoryItem): InventoryItem {
  const sanitized: InventoryItem = {
    id: item.id,
    name: item.name.trim(),
    quantity: nonNegativeInteger(item.quantity),
    minimumQuantity: nonNegativeInteger(item.minimumQuantity),
    unit: item.unit.trim() || 'unidad',
    instructions: item.instructions,
  };
  if (item.medicineId) {
    sanitized.medicineId = item.medicineId;
  }
  return sanitized;
}

async function persistInventory(items: InventoryItem[]): Promise<void> {
  await saveInventory(items.map(sanitizeItem));
}

export function normalizeInventoryItem(value: unknown): InventoryItem | null {
  if (!value || typeof value !== 'object') {
    return null;
  }
  const raw = value as Partial<InventoryItem>;
  if (typeof raw.id !== 'string' || typeof raw.name !== 'string' || !raw.name.trim()) {
    return null;
  }
  const item: InventoryItem = {
    id: raw.id,
    name: raw.name.trim(),
    quantity: nonNegativeInteger(raw.quantity),
    minimumQuantity: nonNegativeInteger(raw.minimumQuantity),
    unit: typeof raw.unit === 'string' && raw.unit.trim() ? raw.unit.trim() : 'unidad',
    instructions: typeof raw.instructions === 'string' ? raw.instructions : '',
  };
  if (typeof raw.medicineId === 'string' && raw.medicineId) {
    item.medicineId = raw.medicineId;
  }
  return item;
}

export function normalizeMedicine(value: unknown): Medicine | null {
  if (!value || typeof value !== 'object') {
    return null;
  }
  const raw = value as Partial<Medicine>;
  if (typeof raw.id !== 'string' || typeof raw.name !== 'string' || !raw.name.trim()) {
    return null;
  }
  const doseQuantity = raw.doseQuantity;
  if (typeof doseQuantity !== 'number' || !Number.isInteger(doseQuantity) || doseQuantity <= 0) {
    return null;
  }
  const weekdays = Array.isArray(raw.weekdays)
    ? raw.weekdays.filter((day): day is WeekdayId => typeof day === 'string' && WEEKDAY_IDS.has(day as WeekdayId))
    : [];
  const times = uniqueSortedTimes(Array.isArray(raw.times) ? raw.times.filter((time): time is string => typeof time === 'string') : []);
  const unit = typeof raw.unit === 'string' && raw.unit.trim() ? raw.unit.trim() : 'unidad';
  const everyDay = typeof raw.everyDay === 'boolean' ? raw.everyDay : weekdays.length === 0;
  const dosesTaken = normalizeDosesTaken(raw.dosesTaken);
  return {
    id: raw.id,
    name: raw.name.trim(),
    dose: typeof raw.dose === 'string' ? raw.dose : `${doseQuantity} ${unit}`,
    times,
    notes: typeof raw.notes === 'string' ? raw.notes : '',
    doseQuantity,
    unit,
    everyDay,
    weekdays: orderedWeekdays(weekdays),
    inventoryItemId: typeof raw.inventoryItemId === 'string' ? raw.inventoryItemId : '',
    notificationIds: Array.isArray(raw.notificationIds)
      ? raw.notificationIds.filter((id): id is string => typeof id === 'string')
      : [],
    ...(dosesTaken.length > 0 ? { dosesTaken } : {}),
  };
}

function normalizeDosesTaken(value: unknown): DoseTaken[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const today = localDateKey(new Date());
  const doses: DoseTaken[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') {
      continue;
    }
    const raw = entry as Partial<DoseTaken>;
    if (typeof raw.date !== 'string' || typeof raw.time !== 'string' || !parseClock(raw.time)) {
      continue;
    }
    if (typeof raw.takenAt !== 'string' || Number.isNaN(new Date(raw.takenAt).getTime())) {
      continue;
    }
    const takenAt = new Date(raw.takenAt).getTime();
    const recent = Date.now() >= takenAt && Date.now() - takenAt <= UNDO_WINDOW_MS;
    if (raw.date < today && !recent) {
      continue;
    }
    const dose: DoseTaken = { date: raw.date, time: raw.time, takenAt: raw.takenAt };
    if (typeof raw.quantity === 'number' && Number.isInteger(raw.quantity) && raw.quantity > 0) {
      dose.quantity = raw.quantity;
    }
    doses.push(dose);
  }
  return doses;
}

export async function readInventory(): Promise<InventoryItem[]> {
  const raw = await listInventory();
  return raw.flatMap((entry) => {
    const item = normalizeInventoryItem(entry);
    return item ? [item] : [];
  });
}

export async function readMedicines(): Promise<Medicine[]> {
  const raw = await listMedicines();
  return raw.flatMap((entry) => {
    const medicine = normalizeMedicine(entry);
    return medicine ? [medicine] : [];
  });
}

let appDataReady: Promise<void> | null = null;

export function ensureAppData(): Promise<void> {
  if (!appDataReady) {
    appDataReady = seedInventoryOnce().catch((error: unknown) => {
      appDataReady = null;
      throw error;
    });
  }
  return appDataReady;
}

async function seedInventoryOnce(): Promise<void> {
  const meta = await ensureStore();
  if (meta.inventorySeeded) {
    return;
  }
  const items = await listInventory();
  if (items.length === 0) {
    const seeded: InventoryItem[] = PRESET_INVENTORY.map((preset) => ({
      id: createId(),
      name: preset.name,
      quantity: 0,
      minimumQuantity: 0,
      unit: preset.unit,
      instructions: '',
    }));
    await persistInventory(seeded);
  }
  const latest = (await readJson<StoreMeta>(StorageKeys.meta)) ?? meta;
  const next: StoreMeta = { ...latest, inventorySeeded: true };
  await writeJson(StorageKeys.meta, next);
}

export async function readStoredMeta(): Promise<StoreMeta> {
  await ensureAppData();
  const meta = await readJson<StoreMeta>(StorageKeys.meta);
  if (!meta || meta.version !== 1 || !meta.initializedAt) {
    throw new StorageError('No se pudo leer la memoria del teléfono.');
  }
  return meta;
}

export async function loadCareData(): Promise<{
  meta: StoreMeta;
  inventory: InventoryItem[];
  medicines: Medicine[];
}> {
  const meta = await readStoredMeta();
  const [inventory, medicines] = await Promise.all([readInventory(), readMedicines()]);
  return { meta, inventory, medicines };
}

export function findMedicineForItem(item: InventoryItem, medicines: Medicine[]): Medicine | undefined {
  return medicines.find((medicine) => medicine.inventoryItemId === item.id || medicine.id === item.medicineId);
}

function withoutMedicineLink(item: InventoryItem): InventoryItem {
  return {
    id: item.id,
    name: item.name,
    quantity: item.quantity,
    minimumQuantity: item.minimumQuantity,
    unit: item.unit,
    instructions: item.instructions,
  };
}

export async function saveInventoryItem(input: {
  id?: string;
  name: string;
  unit: string;
  quantity: number;
  minimumQuantity: number;
  instructions: string;
}): Promise<{ renamedMedicine: Medicine | null }> {
  const name = input.name.trim();
  const unit = input.unit.trim() || 'unidad';
  if (!name) {
    throw new StorageError('Escribí un nombre.');
  }
  if (!Number.isInteger(input.quantity) || input.quantity < 0) {
    throw new StorageError('La cantidad tiene que ser un entero mayor o igual a 0.');
  }
  if (!Number.isInteger(input.minimumQuantity) || input.minimumQuantity < 0) {
    throw new StorageError('El mínimo tiene que ser un entero mayor o igual a 0.');
  }

  const inventory = await readInventory();
  const existing = input.id ? inventory.find((item) => item.id === input.id) : undefined;
  const item: InventoryItem = {
    id: existing?.id ?? createId(),
    name,
    quantity: input.quantity,
    minimumQuantity: input.minimumQuantity,
    unit,
    instructions: input.instructions.trim(),
  };
  if (existing?.medicineId) {
    item.medicineId = existing.medicineId;
  }
  const nextInventory = existing
    ? inventory.map((entry) => (entry.id === item.id ? item : entry))
    : [...inventory, item];
  await persistInventory(nextInventory);

  if (!item.medicineId) {
    return { renamedMedicine: null };
  }

  const medicines = await listMedicines();
  const index = medicines.findIndex((entry) => entry.id === item.medicineId);
  const normalized = index >= 0 ? normalizeMedicine(medicines[index]) : null;
  if (!normalized || (normalized.name === name && normalized.unit === unit)) {
    return { renamedMedicine: null };
  }

  const updated: Medicine = {
    ...normalized,
    name,
    unit,
    dose: `${normalized.doseQuantity} ${unit}`,
  };
  const nextMedicines = medicines.map((entry, entryIndex) => (entryIndex === index ? updated : entry));
  try {
    await saveMedicines(nextMedicines);
  } catch (error) {
    await persistInventory(inventory);
    throw error;
  }
  return { renamedMedicine: updated };
}

export async function deleteInventoryItem(id: string): Promise<void> {
  const [inventory, medicines] = await Promise.all([readInventory(), readMedicines()]);
  const item = inventory.find((entry) => entry.id === id);
  if (!item) {
    return;
  }
  if (findMedicineForItem(item, medicines)) {
    throw new StorageError('Este elemento está vinculado a un medicamento.');
  }
  await persistInventory(inventory.filter((entry) => entry.id !== id));
}

export async function saveMedicineRecord(
  medicine: Medicine,
  stockQuantity: number,
  minimumQuantity: number,
): Promise<void> {
  const name = medicine.name.trim();
  const unit = medicine.unit.trim() || 'unidad';
  if (!name) {
    throw new StorageError('Escribí un nombre.');
  }
  if (!Number.isInteger(medicine.doseQuantity) || medicine.doseQuantity <= 0) {
    throw new StorageError('La cantidad por toma tiene que ser un entero mayor a 0.');
  }
  if (!Number.isInteger(stockQuantity) || stockQuantity < 0) {
    throw new StorageError('La cantidad en el inventario tiene que ser un entero mayor o igual a 0.');
  }
  if (!Number.isInteger(minimumQuantity) || minimumQuantity < 0) {
    throw new StorageError('El mínimo tiene que ser un entero mayor o igual a 0.');
  }
  const times = uniqueSortedTimes(medicine.times);
  if (times.length === 0) {
    throw new StorageError('Agregá al menos un horario.');
  }
  const weekdays = orderedWeekdays(medicine.weekdays);
  if (!medicine.everyDay && weekdays.length === 0) {
    throw new StorageError('Elegí al menos un día.');
  }

  const medicines = await listMedicines();
  const inventory = await readInventory();
  const isNew = !medicines.some((entry) => entry.id === medicine.id);
  let index = -1;
  if (!isNew) {
    index = inventory.findIndex((item) => item.id === medicine.inventoryItemId);
    if (index < 0) {
      index = inventory.findIndex((item) => item.medicineId === medicine.id);
    }
  }

  const base = index >= 0 ? inventory[index] : undefined;
  const item: InventoryItem = {
    id: base?.id ?? createId(),
    name,
    quantity: stockQuantity,
    minimumQuantity,
    unit,
    instructions: base?.instructions ?? '',
    medicineId: medicine.id,
  };
  const stored: Medicine = {
    id: medicine.id,
    name,
    dose: `${medicine.doseQuantity} ${unit}`,
    times,
    notes: medicine.notes ?? '',
    doseQuantity: medicine.doseQuantity,
    unit,
    everyDay: medicine.everyDay,
    weekdays,
    inventoryItemId: item.id,
    notificationIds: medicine.notificationIds,
    ...(medicine.dosesTaken && medicine.dosesTaken.length > 0 ? { dosesTaken: medicine.dosesTaken } : {}),
  };
  const nextInventory = base
    ? inventory.map((entry) => (entry.id === item.id ? item : entry))
    : [...inventory, item];
  const nextMedicines = isNew
    ? [...medicines, stored]
    : medicines.map((entry) => (entry.id === stored.id ? stored : entry));

  await persistInventory(nextInventory);
  try {
    await saveMedicines(nextMedicines);
  } catch (error) {
    await persistInventory(inventory);
    throw error;
  }
}

export async function updateNotificationIds(medicineId: string, notificationIds: string[]): Promise<void> {
  await assignNotificationIds([{ id: medicineId, notificationIds }]);
}

export async function assignNotificationIds(
  updates: { id: string; notificationIds: string[] }[],
): Promise<void> {
  if (updates.length === 0) {
    return;
  }
  const byId = new Map(updates.map((entry) => [entry.id, entry.notificationIds]));
  const medicines = await listMedicines();
  await saveMedicines(
    medicines.map((entry) => {
      const notificationIds = byId.get(entry.id);
      return notificationIds ? { ...entry, notificationIds } : entry;
    }),
  );
}

export async function deleteMedicineWithStock(
  medicineId: string,
  deleteStock: boolean,
): Promise<Medicine | null> {
  const medicines = await listMedicines();
  const raw = medicines.find((entry) => entry.id === medicineId);
  const medicine = raw ? normalizeMedicine(raw) : null;
  if (!medicine) {
    return null;
  }
  const inventory = await readInventory();
  const nextMedicines = medicines.filter((entry) => entry.id !== medicineId);
  const nextInventory = inventory.flatMap((item) => {
    const linked = item.id === medicine.inventoryItemId || item.medicineId === medicineId;
    if (!linked) {
      return [item];
    }
    return deleteStock ? [] : [withoutMedicineLink(item)];
  });

  await saveMedicines(nextMedicines);
  try {
    await persistInventory(nextInventory);
  } catch (error) {
    await saveMedicines(medicines);
    throw error;
  }
  return medicine;
}

function medicineWithDoses(medicine: Medicine, dosesTaken: DoseTaken[]): Medicine {
  const next: Medicine = { ...medicine };
  if (dosesTaken.length > 0) {
    next.dosesTaken = dosesTaken;
  } else {
    delete next.dosesTaken;
  }
  return next;
}

export async function takeMedicineDose(
  medicineId: string,
  time: string,
): Promise<{ name: string; remaining: number; unit: string; doseQuantity: number }> {
  if (!parseClock(time)) {
    throw new StorageError('El horario de la toma no es válido.');
  }
  const medicines = await readMedicines();
  const medicine = medicines.find((entry) => entry.id === medicineId);
  if (!medicine) {
    throw new StorageError('No se encontró el medicamento.');
  }
  if (!Number.isInteger(medicine.doseQuantity) || medicine.doseQuantity <= 0) {
    throw new StorageError('La cantidad por toma no es válida.');
  }
  const today = localDateKey(new Date());
  if (medicine.dosesTaken?.some((dose) => dose.date === today && dose.time === time)) {
    throw new StorageError('Esa toma ya está registrada.');
  }
  const inventory = await readInventory();
  const index = inventory.findIndex(
    (item) => item.id === medicine.inventoryItemId || item.medicineId === medicineId,
  );
  if (index < 0) {
    throw new StorageError('No hay stock de este medicamento en el inventario.');
  }
  const item = inventory[index];
  if (item.quantity < medicine.doseQuantity) {
    throw new StorageError(`Quedan ${item.quantity} ${item.unit}. No se descontó la toma.`);
  }
  const remaining = item.quantity - medicine.doseQuantity;
  const nextInventory = inventory.map((entry, entryIndex) =>
    entryIndex === index ? { ...entry, quantity: remaining } : entry,
  );
  const takenAt = new Date().toISOString();
  const dosesTaken = [
    ...(medicine.dosesTaken ?? []),
    { date: today, time, takenAt, quantity: medicine.doseQuantity },
  ];
  const rawMedicines = await listMedicines();
  const nextMedicines = rawMedicines.map((entry) =>
    entry.id === medicine.id ? medicineWithDoses(medicine, dosesTaken) : entry,
  );
  await persistInventory(nextInventory);
  try {
    await saveMedicines(nextMedicines);
  } catch (error) {
    await persistInventory(inventory);
    throw error;
  }
  return { name: medicine.name, remaining, unit: item.unit, doseQuantity: medicine.doseQuantity };
}

export async function undoMedicineDose(
  medicineId: string,
  time: string,
): Promise<{ name: string; remaining: number; unit: string }> {
  const medicines = await readMedicines();
  const medicine = medicines.find((entry) => entry.id === medicineId);
  if (!medicine) {
    throw new StorageError('No se encontró el medicamento.');
  }
  const taken = findDoseToUndo(medicine, time);
  if (!taken) {
    throw new StorageError('No hay una toma para deshacer.');
  }
  const takenAt = new Date(taken.takenAt).getTime();
  if (!Number.isFinite(takenAt) || Date.now() - takenAt > UNDO_WINDOW_MS) {
    throw new StorageError('Ya pasó el tiempo para deshacer esta toma.');
  }
  const inventory = await readInventory();
  const index = inventory.findIndex(
    (item) => item.id === medicine.inventoryItemId || item.medicineId === medicineId,
  );
  if (index < 0) {
    throw new StorageError('No hay stock de este medicamento en el inventario.');
  }
  const item = inventory[index];
  const remaining = item.quantity + deductedQuantity(taken, medicine.doseQuantity);
  const nextInventory = inventory.map((entry, entryIndex) =>
    entryIndex === index ? { ...entry, quantity: remaining } : entry,
  );
  const dosesTaken = (medicine.dosesTaken ?? []).filter((dose) => dose !== taken);
  const rawMedicines = await listMedicines();
  const nextMedicines = rawMedicines.map((entry) =>
    entry.id === medicine.id ? medicineWithDoses(medicine, dosesTaken) : entry,
  );
  await persistInventory(nextInventory);
  try {
    await saveMedicines(nextMedicines);
  } catch (error) {
    await persistInventory(inventory);
    throw error;
  }
  return { name: medicine.name, remaining, unit: item.unit };
}

function findDoseToUndo(medicine: Medicine, time: string): DoseTaken | undefined {
  const today = localDateKey(new Date());
  const matches = (medicine.dosesTaken ?? []).filter((dose) => dose.time === time);
  const now = Date.now();
  const recent = matches.find((dose) => {
    const takenAt = new Date(dose.takenAt).getTime();
    return Number.isFinite(takenAt) && now >= takenAt && now - takenAt <= UNDO_WINDOW_MS;
  });
  return recent ?? matches.find((dose) => dose.date === today);
}

export async function confirmBagChange(usedById: Record<string, number>): Promise<void> {
  await ensureAppData();
  const inventory = await readInventory();
  const supplies = bagSupplies(inventory);
  const supplyUsed: Record<string, number> = {};
  for (const item of supplies) {
    supplyUsed[item.id] = usedById[item.id] ?? 0;
  }
  const problem = bagChangeStockError(supplies, supplyUsed);
  if (problem) {
    throw new StorageError(problem);
  }

  const nextInventory = inventory.map((item) => {
    if (item.medicineId) {
      return item;
    }
    const used = supplyUsed[item.id] ?? 0;
    return used === 0 ? item : { ...item, quantity: item.quantity - used };
  });
  const changed = nextInventory.some((item, index) => item.quantity !== inventory[index]?.quantity);
  const meta = await readStoredMeta();
  const stamp = new Date().toISOString();
  const lastBagUsage: Record<string, number> = {};
  for (const item of supplies) {
    const used = supplyUsed[item.id] ?? 0;
    if (Number.isInteger(used) && used >= 0) {
      lastBagUsage[item.id] = used;
    }
  }
  const nextMeta: StoreMeta = { ...meta, lastBagChangeAt: stamp, lastBagUsage };

  // El inventario se escribe primero. Si la hora no se puede guardar, se revierte
  // el descuento. Si esa reversa también falla, se reintenta la hora para no dejar
  // el stock descontado sin registro.
  if (changed) {
    await persistInventory(nextInventory);
  }

  try {
    await writeJson(StorageKeys.meta, nextMeta);
  } catch (error) {
    if (!changed) {
      throw new StorageError('No se pudo guardar la hora del cambio.', { cause: error });
    }
    try {
      await persistInventory(inventory);
    } catch {
      try {
        await writeJson(StorageKeys.meta, nextMeta);
        return;
      } catch (retryError) {
        throw new StorageError('No se pudo guardar la hora del cambio ni revertir el inventario.', {
          cause: retryError,
        });
      }
    }
    throw new StorageError('No se pudo guardar la hora del cambio.', { cause: error });
  }
}
