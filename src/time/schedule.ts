import type { WeekdayId } from '../types';

export const WEEKDAYS: { id: WeekdayId; label: string; short: string; expo: number }[] = [
  { id: 'lun', label: 'Lunes', short: 'Lun', expo: 2 },
  { id: 'mar', label: 'Martes', short: 'Mar', expo: 3 },
  { id: 'mie', label: 'Miércoles', short: 'Mié', expo: 4 },
  { id: 'jue', label: 'Jueves', short: 'Jue', expo: 5 },
  { id: 'vie', label: 'Viernes', short: 'Vie', expo: 6 },
  { id: 'sab', label: 'Sábado', short: 'Sáb', expo: 7 },
  { id: 'dom', label: 'Domingo', short: 'Dom', expo: 1 },
];

const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function parseClock(value: string): { hour: number; minute: number } | null {
  const match = TIME_PATTERN.exec(value);
  if (!match) {
    return null;
  }
  return { hour: Number(match[1]), minute: Number(match[2]) };
}

export function formatClock(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function uniqueSortedTimes(times: string[]): string[] {
  const unique = [...new Set(times.filter((time) => parseClock(time) != null))];
  unique.sort((left, right) => left.localeCompare(right));
  return unique;
}

export function orderedWeekdays(days: WeekdayId[]): WeekdayId[] {
  const selected = new Set(days);
  return WEEKDAYS.map((day) => day.id).filter((day) => selected.has(day));
}

function joinSpanish(parts: string[]): string {
  if (parts.length <= 1) {
    return parts[0] ?? '';
  }
  if (parts.length === 2) {
    return `${parts[0]} y ${parts[1]}`;
  }
  return `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}`;
}

export function formatScheduleSentence(medicine: {
  everyDay: boolean;
  weekdays: WeekdayId[];
  times: string[];
}): string {
  const times = uniqueSortedTimes(medicine.times);
  if (times.length === 0) {
    return 'Sin horarios.';
  }
  const clocks = times.length === 1 ? `las ${times[0]}` : `las ${joinSpanish(times)}`;
  if (medicine.everyDay) {
    return `Todos los días a ${clocks}.`;
  }
  const days = WEEKDAYS.filter((day) => medicine.weekdays.includes(day.id)).map((day) =>
    day.label.toLocaleLowerCase('es'),
  );
  if (days.length === 0) {
    return `Sin días, a ${clocks}.`;
  }
  return `Los ${joinSpanish(days)} a ${clocks}.`;
}

export function formatDays(medicine: { everyDay: boolean; weekdays: WeekdayId[] }): string {
  if (medicine.everyDay) {
    return 'Todos los días';
  }
  const labels = WEEKDAYS.filter((day) => medicine.weekdays.includes(day.id)).map((day) => day.short);
  return labels.length > 0 ? labels.join(', ') : 'Sin días';
}

export function expoWeekday(day: WeekdayId): number {
  const found = WEEKDAYS.find((item) => item.id === day);
  if (!found) {
    throw new Error('Día inválido.');
  }
  return found.expo;
}
