const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function formatElapsed(iso: string | undefined, now: number): string {
  if (!iso) {
    return '—';
  }
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) {
    return '—';
  }
  const diff = now - then;
  if (diff < MINUTE) {
    return 'menos de 1 min';
  }
  if (diff < HOUR) {
    return `${Math.floor(diff / MINUTE)} min`;
  }
  if (diff < DAY) {
    const hours = Math.floor(diff / HOUR);
    const minutes = Math.floor((diff % HOUR) / MINUTE);
    return minutes === 0 ? `${hours} h` : `${hours} h ${minutes} min`;
  }
  const days = Math.floor(diff / DAY);
  const hours = Math.floor((diff % DAY) / HOUR);
  const dayLabel = days === 1 ? '1 día' : `${days} días`;
  return hours === 0 ? dayLabel : `${dayLabel} y ${hours} h`;
}
