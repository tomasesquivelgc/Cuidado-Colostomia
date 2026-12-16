import { parseClock } from '../time/schedule';
import type { DoseTaken, Medicine, WeekdayId } from '../types';

export const UNDO_WINDOW_MS = 5 * 60 * 1000;

const WEEKDAY_BY_JS: WeekdayId[] = ['dom', 'lun', 'mar', 'mie', 'jue', 'vie', 'sab'];

export type DoseState = 'pendiente' | 'ahora' | 'atrasada' | 'tomada';

export function localDateKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function isScheduledToday(medicine: Pick<Medicine, 'everyDay' | 'weekdays'>, now: Date): boolean {
  if (medicine.everyDay) {
    return true;
  }
  const weekday = WEEKDAY_BY_JS[now.getDay()];
  return weekday != null && medicine.weekdays.includes(weekday);
}

export function doseState(time: string, taken: DoseTaken | undefined, now: Date): DoseState {
  if (taken) {
    return 'tomada';
  }
  const clock = parseClock(time);
  if (!clock) {
    return 'pendiente';
  }
  const scheduled = new Date(now);
  scheduled.setHours(clock.hour, clock.minute, 0, 0);
  if (now.getTime() < scheduled.getTime()) {
    return 'pendiente';
  }
  if (now.getHours() === clock.hour) {
    return 'ahora';
  }
  return 'atrasada';
}

export function canUndoDose(taken: DoseTaken, now: number): boolean {
  const takenAt = new Date(taken.takenAt).getTime();
  return Number.isFinite(takenAt) && now >= takenAt && now - takenAt <= UNDO_WINDOW_MS;
}

export function deductedQuantity(taken: DoseTaken, fallback: number): number {
  if (typeof taken.quantity === 'number' && Number.isInteger(taken.quantity) && taken.quantity > 0) {
    return taken.quantity;
  }
  return fallback;
}

export function formatClockLabel(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  const hour = String(date.getHours()).padStart(2, '0');
  const minute = String(date.getMinutes()).padStart(2, '0');
  return `${hour}:${minute}`;
}

export function doseStatusLabel(state: DoseState, taken?: DoseTaken): string {
  if (state === 'tomada') {
    const hour = taken ? formatClockLabel(taken.takenAt) : '';
    return hour ? `Tomada a las ${hour}` : 'Tomada';
  }
  if (state === 'ahora') {
    return 'Ahora';
  }
  if (state === 'atrasada') {
    return 'Atrasada';
  }
  return 'Pendiente';
}

export type TodayDose = {
  medicine: Medicine;
  time: string;
  state: DoseState;
  taken?: DoseTaken;
};

export function todaysDoses(medicines: Medicine[], now: Date): TodayDose[] {
  const date = localDateKey(now);
  const doses: TodayDose[] = [];
  for (const medicine of medicines) {
    if (!isScheduledToday(medicine, now)) {
      continue;
    }
    for (const time of medicine.times) {
      const taken = medicine.dosesTaken?.find((dose) => dose.date === date && dose.time === time);
      doses.push({
        medicine,
        time,
        state: doseState(time, taken, now),
        taken,
      });
    }
  }
  doses.sort(
    (left, right) =>
      left.time.localeCompare(right.time) || left.medicine.name.localeCompare(right.medicine.name, 'es'),
  );
  return doses;
}

export function urgentSlot(doses: TodayDose[]): TodayDose[] {
  const late = doses.filter((dose) => dose.state === 'atrasada');
  const pool = late.length > 0 ? late : doses.filter((dose) => dose.state === 'ahora');
  if (pool.length === 0) {
    return [];
  }
  const time = [...pool].sort((left, right) => left.time.localeCompare(right.time))[0]?.time;
  return pool.filter((dose) => dose.time === time);
}
