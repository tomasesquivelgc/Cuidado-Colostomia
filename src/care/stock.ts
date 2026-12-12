import type { InventoryItem } from '../types';

export function bagChangeStockError(
  items: InventoryItem[],
  usedById: Record<string, number>,
): string | null {
  const lines: string[] = [];
  for (const item of items) {
    const used = usedById[item.id] ?? 0;
    if (!Number.isInteger(used) || used < 0) {
      lines.push(`${item.name}: la cantidad tiene que ser un entero mayor o igual a 0.`);
      continue;
    }
    if (used > item.quantity) {
      lines.push(`De ${item.name} quedan ${item.quantity} ${item.unit}. Ajustá la cantidad.`);
    }
  }
  return lines.length > 0 ? lines.join('\n') : null;
}

export function parseCount(text: string): number | null {
  const trimmed = text.trim();
  if (trimmed === '') {
    return 0;
  }
  if (!/^\d+$/.test(trimmed)) {
    return null;
  }
  const value = Number(trimmed);
  return Number.isSafeInteger(value) ? value : null;
}
