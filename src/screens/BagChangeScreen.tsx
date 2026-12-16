import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { finishBagChange } from '../care/actions';
import { bagChangeMinimumNote, bagChangeStockError, bagSupplies, parseCount, suggestedBagUse } from '../care/stock';
import { PrimaryButton, QuantityControl, ScreenHeader, SecondaryButton } from '../components/controls';
import { useHardwareBack } from '../hooks/useHardwareBack';
import { loadCareData } from '../storage/records';
import { errorMessage } from '../text';
import { theme } from '../theme';
import type { InventoryItem } from '../types';

const PREPARE_ITEMS = [
  'Bolsa nueva',
  'Guantes',
  'Gasas',
  'Estopa',
  'Agua y jabón blanco',
  'Polvo de colostomía',
  'Disco, si usás uno (opcional)',
  'Pasta para relleno (opcional)',
];

const NAME_MATCHERS: ((name: string) => boolean)[] = [
  (name) => name.includes('bolsa'),
  (name) => name.includes('guante'),
  (name) => name.includes('gasa'),
  (name) => name.includes('estopa'),
  (name) => name.includes('jabón') || name.includes('jabon'),
  (name) => name.includes('polvo'),
  (name) => name.includes('disco'),
  (name) => name.includes('pasta'),
];

const PREPARE_NOTE_INDEXES = [1, 2, 3];

const STEP_NOTE_INDEXES: number[][] = [
  [],
  [4],
  [],
  [5],
  [0, 6],
  [6],
  [7],
  [0],
];

const STEPS: { text: string; optional: boolean }[] = [
  { text: 'Remover la bolsa actual.', optional: false },
  { text: 'Limpiar la zona con agua y jabón blanco. Luego enjuagar.', optional: false },
  { text: 'Secar bien el área.', optional: false },
  { text: 'Usar polvo de colostomía para evitar irritación y heridas.', optional: false },
  { text: 'Medir el agujero para cortar en la bolsa nueva.', optional: false },
  { text: 'Cambiar el disco si es que hay uno y es necesario.', optional: true },
  { text: 'Aplicar pasta para relleno.', optional: true },
  { text: 'Colocar la nueva bolsa.', optional: false },
];

type Phase = { name: 'prepare' } | { name: 'steps'; index: number } | { name: 'usage' };

type BagChangeScreenProps = {
  onCancel: () => void;
  onDone: (notice: string) => void;
};

function folded(name: string): string {
  return name.toLocaleLowerCase('es');
}

function itemInStock(items: InventoryItem[], matcherIndex: number): boolean {
  const match = NAME_MATCHERS[matcherIndex];
  if (!match) {
    return false;
  }
  return items.some((item) => item.quantity > 0 && match(folded(item.name)));
}

function instructionLines(items: InventoryItem[], matcherIndexes: number[]): string[] {
  const lines: string[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const text = item.instructions.trim();
    if (!text || seen.has(item.id)) {
      continue;
    }
    const name = folded(item.name);
    const matches = matcherIndexes.some((index) => NAME_MATCHERS[index]?.(name));
    if (!matches) {
      continue;
    }
    seen.add(item.id);
    lines.push(`${item.name}: ${text}`);
  }
  return lines;
}

export default function BagChangeScreen({ onCancel, onDone }: BagChangeScreenProps) {
  const [phase, setPhase] = useState<Phase>({ name: 'prepare' });
  const [checked, setChecked] = useState<boolean[]>(() => PREPARE_ITEMS.map(() => false));
  const [inventory, setInventory] = useState<InventoryItem[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const checksTouched = useRef(false);
  const countsTouched = useRef(false);

  useEffect(() => {
    let active = true;
    void loadCareData()
      .then((data) => {
        if (!active) {
          return;
        }
        const supplies = bagSupplies(data.inventory);
        setInventory(supplies);
        if (!checksTouched.current) {
          setChecked(PREPARE_ITEMS.map((_, index) => itemInStock(supplies, index)));
        }
        if (!countsTouched.current) {
          setCounts(
            Object.fromEntries(
              supplies.map((item) => [
                item.id,
                String(suggestedBagUse(item, data.meta.lastBagUsage?.[item.id])),
              ]),
            ),
          );
        }
      })
      .catch((reason: unknown) => {
        if (active) {
          setLoadError(errorMessage(reason));
        }
      });
    return () => {
      active = false;
    };
  }, []);

  function goBack() {
    setError(null);
    if (phase.name === 'prepare') {
      onCancel();
      return;
    }
    if (phase.name === 'steps') {
      setPhase(phase.index === 0 ? { name: 'prepare' } : { name: 'steps', index: phase.index - 1 });
      return;
    }
    setPhase({ name: 'steps', index: STEPS.length - 1 });
  }

  useHardwareBack(goBack);

  function goNext() {
    setError(null);
    if (phase.name === 'prepare') {
      setPhase({ name: 'steps', index: 0 });
      return;
    }
    if (phase.name !== 'steps') {
      return;
    }
    if (phase.index < STEPS.length - 1) {
      setPhase({ name: 'steps', index: phase.index + 1 });
      return;
    }
    setPhase({ name: 'usage' });
  }

  const usedById = useMemo(() => {
    const used: Record<string, number> = {};
    if (!inventory) {
      return used;
    }
    for (const item of inventory) {
      const parsed = parseCount(counts[item.id] ?? '0');
      if (parsed != null) {
        used[item.id] = parsed;
      }
    }
    return used;
  }, [counts, inventory]);

  const liveError = useMemo(() => {
    if (!inventory || phase.name !== 'usage') {
      return null;
    }
    for (const item of inventory) {
      if (parseCount(counts[item.id] ?? '0') == null) {
        return `${item.name}: la cantidad tiene que ser un entero mayor o igual a 0.`;
      }
    }
    return bagChangeStockError(inventory, usedById);
  }, [counts, inventory, phase.name, usedById]);

  const minimumNote =
    inventory && phase.name === 'usage' && !liveError ? bagChangeMinimumNote(inventory, usedById) : null;

  async function onConfirm() {
    if (!inventory || saving) {
      return;
    }
    const nextUsed: Record<string, number> = {};
    for (const item of inventory) {
      const parsed = parseCount(counts[item.id] ?? '0');
      if (parsed == null) {
        setError(`${item.name}: la cantidad tiene que ser un entero mayor o igual a 0.`);
        return;
      }
      nextUsed[item.id] = parsed;
    }
    const stockError = bagChangeStockError(inventory, nextUsed);
    if (stockError) {
      setError(stockError);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await finishBagChange(nextUsed);
      onDone('El cambio quedó registrado y el inventario se actualizó.');
    } catch (confirmError) {
      setError(errorMessage(confirmError));
      setSaving(false);
    }
  }

  const step = phase.name === 'steps' ? STEPS[phase.index] : null;
  const missing =
    inventory == null
      ? []
      : PREPARE_ITEMS.filter((_, index) => !itemInStock(inventory, index));
  const prepareNotes = inventory ? instructionLines(inventory, PREPARE_NOTE_INDEXES) : [];
  const stepNotes =
    inventory && phase.name === 'steps' ? instructionLines(inventory, STEP_NOTE_INDEXES[phase.index] ?? []) : [];

  return (
    <View style={styles.screen}>
      <ScreenHeader onCancel={onCancel} title="Cambio de bolsa" />
      {phase.name === 'prepare' ? (
        <ScrollView contentContainerStyle={styles.content} style={styles.flex}>
          <Text accessibilityRole="header" style={styles.phaseTitle}>
            Tené a mano
          </Text>
          <Text style={styles.help}>Lo que hay en stock ya está marcado. Podés avanzar aunque falte algo.</Text>
          {missing.length > 0 ? (
            <Text style={styles.note}>Falta en el inventario: {missing.join(', ')}.</Text>
          ) : null}
          {PREPARE_ITEMS.map((label, index) => {
            const isChecked = checked[index] === true;
            return (
              <Pressable
                key={label}
                accessibilityRole="checkbox"
                accessibilityLabel={label}
                accessibilityState={{ checked: isChecked }}
                onPress={() => {
                  checksTouched.current = true;
                  setChecked((current) => current.map((value, itemIndex) => (itemIndex === index ? !value : value)));
                }}
                style={styles.checkRow}
              >
                <View style={[styles.box, isChecked && styles.boxChecked]}>
                  {isChecked ? <Text style={styles.checkMark}>✓</Text> : null}
                </View>
                <Text style={styles.checkLabel}>{label}</Text>
              </Pressable>
            );
          })}
          {prepareNotes.map((line) => (
            <Text key={line} style={styles.help}>
              {line}
            </Text>
          ))}
        </ScrollView>
      ) : null}

      {phase.name === 'steps' && step ? (
        <View style={styles.stepWrap}>
          <Text accessibilityRole="header" style={styles.stepText}>
            {step.text}
          </Text>
          <Text style={styles.stepCount}>Paso {phase.index + 1} de 8</Text>
          {step.optional ? <Text style={styles.help}>Opcional. Podés omitirlo.</Text> : null}
          {stepNotes.map((line) => (
            <Text key={line} style={styles.help}>
              {line}
            </Text>
          ))}
        </View>
      ) : null}

      {phase.name === 'usage' ? (
        <View style={styles.usage}>
          <Text accessibilityRole="header" style={styles.phaseTitle}>
            ¿Cuántos usaste?
          </Text>
          <Text style={styles.help}>Si no usaste nada, dejá todo en cero y guardá igual.</Text>
          {loadError ? <Text style={styles.error}>{loadError}</Text> : null}
          {inventory == null && !loadError ? (
            <ActivityIndicator color={theme.text} size="large" />
          ) : (
            <ScrollView contentContainerStyle={styles.usageList} style={styles.flex}>
              {inventory?.length === 0 ? (
            <Text style={styles.help}>
              No hay insumos de cambio para descontar. Podés guardar igual para registrar la hora.
            </Text>
          ) : null}
          {inventory?.map((item) => {
                const used = parseCount(counts[item.id] ?? '0');
                const over = used != null && used > item.quantity;
                const stockText =
                  item.quantity <= 0
                    ? `Sin stock. Quedan 0 ${item.unit}.`
                    : `Quedan ${item.quantity} ${item.unit}.`;
                return (
                  <View key={item.id} style={styles.usageRow}>
                    <Text style={styles.usageName}>{item.name}</Text>
                    <Text style={[styles.stock, item.quantity <= 0 || over ? styles.error : null]}>{stockText}</Text>
                    <QuantityControl
                      accessibilityLabel={`Cantidad usada de ${item.name}`}
                      onChange={(value) => {
                        countsTouched.current = true;
                        setCounts((current) => ({ ...current, [item.id]: value }));
                      }}
                      value={counts[item.id] ?? '0'}
                    />
                  </View>
                );
              })}
            </ScrollView>
          )}
        </View>
      ) : null}

      <View style={styles.actions}>
        {error || (phase.name === 'usage' && liveError) ? (
          <Text accessibilityLiveRegion="assertive" style={styles.error}>
            {error ?? liveError}
          </Text>
        ) : null}
        {minimumNote ? <Text style={styles.note}>{minimumNote}</Text> : null}
        {phase.name === 'usage' ? (
          <>
            <SecondaryButton accessibilityLabel="Atrás" disabled={saving} label="Atrás" onPress={goBack} />
            <PrimaryButton
              accessibilityLabel="Descontar y guardar"
              disabled={saving || inventory == null || Boolean(liveError)}
              label={saving ? 'Guardando…' : 'Descontar y guardar'}
              onPress={() => {
                void onConfirm();
              }}
            />
          </>
        ) : (
          <>
            {step?.optional ? (
              <SecondaryButton accessibilityLabel="Omitir paso" label="Omitir" onPress={goNext} />
            ) : null}
            <View style={styles.actionRow}>
              <View style={styles.actionSlot}>
                <SecondaryButton accessibilityLabel="Atrás" label="Atrás" onPress={goBack} />
              </View>
              <View style={styles.actionSlot}>
                <PrimaryButton
                  accessibilityLabel={
                    step && phase.name === 'steps' && phase.index === STEPS.length - 1 ? 'Terminé' : 'Siguiente'
                  }
                  label={
                    phase.name === 'steps' && phase.index === STEPS.length - 1
                      ? 'Terminé'
                      : step?.optional
                        ? 'Lo hice'
                        : 'Siguiente'
                  }
                  onPress={goNext}
                />
              </View>
            </View>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    backgroundColor: theme.background,
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  content: {
    gap: 12,
    padding: 16,
    paddingBottom: 24,
  },
  phaseTitle: {
    color: theme.text,
    fontSize: 28,
    fontWeight: '700',
  },
  help: {
    color: theme.muted,
    fontSize: 17,
    lineHeight: 24,
  },
  note: {
    color: theme.warning,
    fontSize: 17,
    lineHeight: 24,
  },
  checkRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    minHeight: 52,
  },
  box: {
    alignItems: 'center',
    backgroundColor: theme.card,
    borderColor: theme.border,
    borderRadius: 8,
    borderWidth: 1,
    height: 32,
    justifyContent: 'center',
    width: 32,
  },
  boxChecked: {
    backgroundColor: theme.ok,
    borderColor: theme.ok,
  },
  checkMark: {
    color: theme.onAccent,
    fontSize: 18,
    fontWeight: '700',
  },
  checkLabel: {
    color: theme.text,
    flex: 1,
    fontSize: 20,
    lineHeight: 26,
  },
  stepWrap: {
    flex: 1,
    gap: 12,
    justifyContent: 'center',
    padding: 20,
  },
  stepCount: {
    color: theme.muted,
    fontSize: 17,
    fontWeight: '700',
  },
  stepText: {
    color: theme.text,
    fontSize: 28,
    fontWeight: '700',
    lineHeight: 36,
  },
  usage: {
    flex: 1,
    gap: 8,
    minHeight: 0,
    paddingHorizontal: 16,
  },
  usageList: {
    gap: 16,
    paddingBottom: 16,
  },
  usageRow: {
    backgroundColor: theme.card,
    borderColor: theme.border,
    borderRadius: 16,
    borderWidth: 1,
    gap: 8,
    padding: 12,
  },
  usageName: {
    color: theme.text,
    fontSize: 17,
    fontWeight: '700',
  },
  stock: {
    color: theme.muted,
    fontSize: 17,
    lineHeight: 24,
  },
  actions: {
    flexShrink: 0,
    gap: 10,
    padding: 16,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  actionSlot: {
    flex: 1,
  },
  error: {
    color: theme.danger,
    fontSize: 17,
    lineHeight: 24,
  },
});
