import * as Notifications from 'expo-notifications';
import { Linking, Platform } from 'react-native';
import { expoWeekday, parseClock } from '../time/schedule';
import type { Medicine } from '../types';

export const MEDICINE_CHANNEL_ID = 'medicamentos';

function configureNotificationHandling(): void {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

export async function ensureAndroidChannel(): Promise<void> {
  if (Platform.OS !== 'android') {
    return;
  }
  try {
    await Notifications.setNotificationChannelAsync(MEDICINE_CHANNEL_ID, {
      name: 'Medicamentos',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#FF3D4ED8',
    });
  } catch {
    // Expo Go en Android rechaza esta llamada con un NullPointerException nativo.
    // El recordatorio igual se programa: si el canal no existe, Android usa el de respaldo.
  }
}

if (Platform.OS !== 'web') {
  try {
    configureNotificationHandling();
  } catch {
    // El handler solo decide cómo se ve el aviso con la app abierta.
  }
  void ensureAndroidChannel().catch(() => undefined);
}

function isGranted(settings: Notifications.NotificationPermissionsStatus): boolean {
  return (
    settings.granted || settings.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL
  );
}

export async function reminderPermissionState(): Promise<'granted' | 'denied' | 'unsupported'> {
  if (Platform.OS === 'web') {
    return 'unsupported';
  }
  try {
    const settings = await Notifications.getPermissionsAsync();
    return isGranted(settings) ? 'granted' : 'denied';
  } catch {
    return 'unsupported';
  }
}

export async function askReminderPermission(openSettings = false): Promise<boolean> {
  if (Platform.OS === 'web') {
    return false;
  }
  try {
    await ensureAndroidChannel();
    const current = await Notifications.getPermissionsAsync();
    if (isGranted(current)) {
      return true;
    }
    if (!current.canAskAgain) {
      if (openSettings) {
        await Linking.openSettings();
      }
      return false;
    }
    const next = await Notifications.requestPermissionsAsync({
      ios: {
        allowAlert: true,
        allowBadge: false,
        allowSound: true,
      },
    });
    return isGranted(next);
  } catch {
    return false;
  }
}

export async function cancelReminderIds(ids: string[]): Promise<void> {
  if (Platform.OS === 'web' || ids.length === 0) {
    return;
  }
  await Promise.all(
    ids.map(async (id) => {
      try {
        await Notifications.cancelScheduledNotificationAsync(id);
      } catch {
        // El aviso ya puede haber sido cancelado.
      }
    }),
  );
}

export async function scheduleMedicineReminders(medicine: Medicine): Promise<string[]> {
  if (Platform.OS === 'web') {
    return [];
  }
  await ensureAndroidChannel();
  const ids: string[] = [];
  const content: Notifications.NotificationContentInput = {
    title: `Hora de ${medicine.name}`,
    body: `Tomar ${medicine.doseQuantity} ${medicine.unit}`,
    sound: 'default',
    data: { medicineId: medicine.id },
  };

  try {
    const clocks = medicine.times.flatMap((time) => {
      const clock = parseClock(time);
      return clock ? [clock] : [];
    });
    if (clocks.length === 0) {
      throw new Error('No hay un horario válido para el recordatorio.');
    }

    if (medicine.everyDay) {
      for (const clock of clocks) {
        const id = await Notifications.scheduleNotificationAsync({
          content,
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DAILY,
            hour: clock.hour,
            minute: clock.minute,
            channelId: MEDICINE_CHANNEL_ID,
            delivery: 'alarmClock',
          },
        });
        ids.push(id);
      }
    } else {
      for (const day of medicine.weekdays) {
        for (const clock of clocks) {
          const id = await Notifications.scheduleNotificationAsync({
            content,
            trigger: {
              type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
              weekday: expoWeekday(day),
              hour: clock.hour,
              minute: clock.minute,
              channelId: MEDICINE_CHANNEL_ID,
              delivery: 'alarmClock',
            },
          });
          ids.push(id);
        }
      }
    }

    if (ids.length === 0) {
      throw new Error('No se pudo programar el recordatorio.');
    }
    return ids;
  } catch (error) {
    await cancelReminderIds(ids);
    throw error;
  }
}

let reminderTail: Promise<unknown> = Promise.resolve();

export function withReminderLock<T>(task: () => Promise<T>): Promise<T> {
  const run = reminderTail.then(task, task);
  reminderTail = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}
