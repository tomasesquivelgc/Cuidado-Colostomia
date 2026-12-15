import type { InventoryItem } from '../types';

export type StockLevel = 'out' | 'low' | 'ok';

export function stockLevel(item: Pick<InventoryItem, 'quantity' | 'minimumQuantity'>): StockLevel {
  if (item.quantity <= 0) {
    return 'out';
  }
  if (item.quantity <= item.minimumQuantity) {
    return 'low';
  }
  return 'ok';
}

const STOCK_RANK: Record<StockLevel, number> = { out: 0, low: 1, ok: 2 };

export function compareForRestock(left: InventoryItem, right: InventoryItem): number {
  const byLevel = STOCK_RANK[stockLevel(left)] - STOCK_RANK[stockLevel(right)];
  if (byLevel !== 0) {
    return byLevel;
  }
  if (left.quantity !== right.quantity) {
    return left.quantity - right.quantity;
  }
  return left.name.localeCompare(right.name, 'es');
}

export function bagSupplies(items: InventoryItem[]): InventoryItem[] {
  return items.filter((item) => !item.medicineId);
}

export function stockLabel(item: Pick<InventoryItem, 'quantity' | 'minimumQuantity'>): string {
  const level = stockLevel(item);
  if (level === 'out') {
    return 'Sin stock';
  }
  if (item.quantity === item.minimumQuantity) {
    return 'En el mínimo';
  }
  if (level === 'low') {
    return 'Bajo el mínimo';
  }
  return 'En orden';
}

export function suggestedBagUse(
  item: Pick<InventoryItem, 'name'>,
  lastUsed: number | undefined,
): number {
  if (typeof lastUsed === 'number' && Number.isInteger(lastUsed) && lastUsed >= 0) {
    return lastUsed;
  }
  return item.name.toLocaleLowerCase('es').includes('bolsa') ? 1 : 0;
}

export function bagChangeMinimumNote(
  items: InventoryItem[],
  usedById: Record<string, number>,
): string | null {
  const lines: string[] = [];
  for (const item of items) {
    const used = usedById[item.id] ?? 0;
    if (!Number.isInteger(used) || used < 0 || used > item.quantity) {
      continue;
    }
    const left = item.quantity - used;
    if (left <= 0) {
      lines.push(`${item.name} va a quedar sin stock.`);
      continue;
    }
    if (left < item.minimumQuantity) {
      lines.push(`${item.name} va a quedar en ${left} ${item.unit}, por debajo del mínimo.`);
      continue;
    }
    if (left === item.minimumQuantity) {
      lines.push(`${item.name} va a quedar en ${left} ${item.unit}, en el mínimo.`);
    }
  }
  return lines.length > 0 ? lines.join('\n') : null;
}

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
