import { createId } from '../id';
import {
  askReminderPermission,
  cancelReminderIds,
  reminderPermissionState,
  scheduleMedicineReminders,
  withReminderLock,
} from '../notifications/reminders';
import {
  assignNotificationIds,
  confirmBagChange,
  deleteInventoryItem,
  deleteMedicineWithStock,
  readMedicines,
  saveInventoryItem,
  saveMedicineRecord,
  takeMedicineDose,
  undoMedicineDose,
  updateNotificationIds,
} from '../storage/records';
import { orderedWeekdays, uniqueSortedTimes } from '../time/schedule';
import type { InventoryItem, Medicine, WeekdayId } from '../types';

export type MedicineDraft = {
  id?: string;
  name: string;
  doseQuantity: number;
  unit: string;
  times: string[];
  everyDay: boolean;
  weekdays: WeekdayId[];
  stockQuantity: number;
  minimumQuantity: number;
  notes?: string;
};

async function scheduleAndStore(medicine: Medicine, previousIds: string[]): Promise<string[]> {
  const notificationIds = await scheduleMedicineReminders(medicine);
  try {
    await updateNotificationIds(medicine.id, notificationIds);
  } catch (error) {
    await cancelReminderIds(notificationIds);
    throw error;
  }
  await cancelReminderIds(previousIds.filter((id) => !notificationIds.includes(id)));
  return notificationIds;
}

export async function submitInventory(input: {
  id?: string;
  name: string;
  unit: string;
  quantity: number;
  minimumQuantity: number;
  instructions: string;
}): Promise<string | undefined> {
  return withReminderLock(async () => {
    const { renamedMedicine } = await saveInventoryItem(input);
    if (!renamedMedicine) {
      return undefined;
    }
    const permission = await reminderPermissionState();
    if (permission !== 'granted') {
      await cancelReminderIds(renamedMedicine.notificationIds);
      await updateNotificationIds(renamedMedicine.id, []);
      return 'El elemento se guardó. El recordatorio no va a sonar hasta que lo permitas.';
    }
    try {
      await scheduleAndStore({ ...renamedMedicine, notificationIds: [] }, renamedMedicine.notificationIds);
      return undefined;
    } catch {
      return 'El elemento se guardó, pero no se pudieron actualizar los recordatorios.';
    }
  });
}

export async function removeInventoryItem(item: InventoryItem, medicines: Medicine[]): Promise<void> {
  const linked = medicines.find(
    (medicine) => medicine.inventoryItemId === item.id || medicine.id === item.medicineId,
  );
  if (linked) {
    throw new Error('Este elemento está vinculado a un medicamento.');
  }
  await deleteInventoryItem(item.id);
}

export async function removeLinkedMedicine(medicineId: string, deleteStock: boolean): Promise<void> {
  await withReminderLock(async () => {
    const medicine = await deleteMedicineWithStock(medicineId, deleteStock);
    if (medicine) {
      await cancelReminderIds(medicine.notificationIds);
    }
  });
}

export async function submitMedicine(draft: MedicineDraft): Promise<string> {
  return withReminderLock(async () => {
    const name = draft.name.trim();
    const unit = draft.unit.trim() || 'unidad';
    const times = uniqueSortedTimes(draft.times);
    const weekdays = orderedWeekdays(draft.weekdays);
    if (!name) {
      throw new Error('Escribí un nombre.');
    }
    if (!Number.isInteger(draft.doseQuantity) || draft.doseQuantity <= 0) {
      throw new Error('La cantidad por toma tiene que ser un entero mayor a 0.');
    }
    if (!Number.isInteger(draft.stockQuantity) || draft.stockQuantity < 0) {
      throw new Error('La cantidad en el inventario tiene que ser un entero mayor o igual a 0.');
    }
    if (!Number.isInteger(draft.minimumQuantity) || draft.minimumQuantity < 0) {
      throw new Error('El mínimo tiene que ser un entero mayor o igual a 0.');
    }
    if (times.length === 0) {
      throw new Error('Agregá al menos un horario.');
    }
    if (!draft.everyDay && weekdays.length === 0) {
      throw new Error('Elegí al menos un día.');
    }

    const existing = await readMedicines();
    const previous = draft.id ? existing.find((medicine) => medicine.id === draft.id) : undefined;
    const isFirst = !previous && existing.length === 0;
    const permission = await reminderPermissionState();
    let granted = permission === 'granted';
    if (!granted && permission !== 'unsupported' && isFirst) {
      granted = await askReminderPermission(false);
    }

    const medicine: Medicine = {
      id: previous?.id ?? createId(),
      name,
      dose: `${draft.doseQuantity} ${unit}`,
      times,
      notes: previous?.notes ?? draft.notes ?? '',
      doseQuantity: draft.doseQuantity,
      unit,
      everyDay: draft.everyDay,
      weekdays,
      inventoryItemId: previous?.inventoryItemId ?? '',
      notificationIds: [],
      ...(previous?.dosesTaken && previous.dosesTaken.length > 0 ? { dosesTaken: previous.dosesTaken } : {}),
    };

    let notificationIds: string[] = [];
    let remindersFailed = false;
    if (granted) {
      try {
        notificationIds = await scheduleMedicineReminders(medicine);
      } catch {
        remindersFailed = true;
        notificationIds = [];
      }
    }

    try {
      await saveMedicineRecord({ ...medicine, notificationIds }, draft.stockQuantity, draft.minimumQuantity);
    } catch (error) {
      await cancelReminderIds(notificationIds);
      throw error;
    }

    if (previous) {
      await cancelReminderIds(previous.notificationIds.filter((id) => !notificationIds.includes(id)));
    }

    if (!granted) {
      if (permission === 'unsupported') {
        return 'El medicamento se guardó. Los recordatorios suenan en el teléfono.';
      }
      return 'El medicamento se guardó. El recordatorio no va a sonar hasta que lo permitas.';
    }
    if (remindersFailed) {
      return 'El medicamento se guardó, pero no se pudo programar el recordatorio.';
    }
    return 'El medicamento se guardó.';
  });
}

export async function markMedicineTaken(medicineId: string, time: string) {
  return takeMedicineDose(medicineId, time);
}

export async function undoTakenDose(medicineId: string, time: string) {
  return undoMedicineDose(medicineId, time);
}

export async function finishBagChange(usedById: Record<string, number>): Promise<void> {
  await confirmBagChange(usedById);
}

export async function ensurePendingReminders(): Promise<{
  medicines: Medicine[];
  permission: 'granted' | 'denied' | 'unsupported';
}> {
  return withReminderLock(async () => {
    const permission = await reminderPermissionState();
    const medicines = await readMedicines();
    if (permission !== 'granted') {
      return { medicines, permission };
    }

    const pending = medicines.filter(
      (medicine) => medicine.notificationIds.length === 0 && medicine.times.length > 0,
    );
    if (pending.length === 0) {
      return { medicines, permission };
    }

    const created: { id: string; notificationIds: string[] }[] = [];
    try {
      for (const medicine of pending) {
        const notificationIds = await scheduleMedicineReminders(medicine);
        created.push({ id: medicine.id, notificationIds });
      }
      const latest = await readMedicines();
      const createdIds = new Map(created.map((entry) => [entry.id, entry.notificationIds]));
      const orphans: string[] = [];
      let changed = false;
      const updated = latest.map((medicine) => {
        const notificationIds = createdIds.get(medicine.id);
        if (!notificationIds) {
          return medicine;
        }
        if (medicine.notificationIds.length > 0) {
          orphans.push(...notificationIds);
          return medicine;
        }
        changed = true;
        return { ...medicine, notificationIds };
      });
      const stillThere = new Set(latest.map((medicine) => medicine.id));
      for (const entry of created) {
        if (!stillThere.has(entry.id)) {
          orphans.push(...entry.notificationIds);
        }
      }
      await cancelReminderIds(orphans);
      if (changed) {
        await assignNotificationIds(
          updated
            .filter((medicine) => {
              const previous = latest.find((item) => item.id === medicine.id);
              return previous != null && previous.notificationIds.length === 0 && medicine.notificationIds.length > 0;
            })
            .map((medicine) => ({ id: medicine.id, notificationIds: medicine.notificationIds })),
        );
      }
      return { medicines: changed ? updated : latest, permission };
    } catch (error) {
      await cancelReminderIds(created.flatMap((entry) => entry.notificationIds));
      throw error;
    }
  });
}

export async function requestRemindersAgain(): Promise<'granted' | 'denied' | 'unsupported'> {
  const granted = await askReminderPermission(true);
  if (!granted) {
    return reminderPermissionState();
  }
  const synced = await ensurePendingReminders();
  return synced.permission;
}
