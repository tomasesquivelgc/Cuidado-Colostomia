import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { finishBagChange } from '../care/actions';
import { bagChangeStockError, parseCount } from '../care/stock';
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

export default function BagChangeScreen({ onCancel, onDone }: BagChangeScreenProps) {
  const [phase, setPhase] = useState<Phase>({ name: 'prepare' });
  const [checked, setChecked] = useState<boolean[]>(() => PREPARE_ITEMS.map(() => false));
  const [inventory, setInventory] = useState<InventoryItem[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    void loadCareData()
      .then((data) => {
        if (!active) {
          return;
        }
        setInventory(data.inventory);
        setCounts(Object.fromEntries(data.inventory.map((item) => [item.id, '0'])));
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

  const liveError = useMemo(() => {
    if (!inventory || phase.name !== 'usage') {
      return null;
    }
    const usedById: Record<string, number> = {};
    for (const item of inventory) {
      const parsed = parseCount(counts[item.id] ?? '0');
      if (parsed == null) {
        return `${item.name}: la cantidad tiene que ser un entero mayor o igual a 0.`;
      }
      usedById[item.id] = parsed;
    }
    return bagChangeStockError(inventory, usedById);
  }, [counts, inventory, phase.name]);

  async function onConfirm() {
    if (!inventory || saving) {
      return;
    }
    const usedById: Record<string, number> = {};
    for (const item of inventory) {
      const parsed = parseCount(counts[item.id] ?? '0');
      if (parsed == null) {
        setError(`${item.name}: la cantidad tiene que ser un entero mayor o igual a 0.`);
        return;
      }
      usedById[item.id] = parsed;
    }
    const stockError = bagChangeStockError(inventory, usedById);
    if (stockError) {
      setError(stockError);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await finishBagChange(usedById);
      onDone('El cambio quedó registrado y el inventario se actualizó.');
    } catch (confirmError) {
      setError(errorMessage(confirmError));
      setSaving(false);
    }
  }

  const step = phase.name === 'steps' ? STEPS[phase.index] : null;

  return (
    <View style={styles.screen}>
      <ScreenHeader onCancel={onCancel} title="Cambio de bolsa" />
      {phase.name === 'prepare' ? (
        <ScrollView contentContainerStyle={styles.content} style={styles.flex}>
          <Text accessibilityRole="header" style={styles.phaseTitle}>
            Tené a mano
          </Text>
          <Text style={styles.help}>Podés avanzar aunque no marques todo.</Text>
          {PREPARE_ITEMS.map((label, index) => {
            const isChecked = checked[index] === true;
            return (
              <Pressable
                key={label}
                accessibilityRole="checkbox"
                accessibilityLabel={label}
                accessibilityState={{ checked: isChecked }}
                onPress={() =>
                  setChecked((current) => current.map((value, itemIndex) => (itemIndex === index ? !value : value)))
                }
                style={styles.checkRow}
              >
                <View style={[styles.box, isChecked && styles.boxChecked]}>
                  {isChecked ? <Text style={styles.checkMark}>✓</Text> : null}
                </View>
                <Text style={styles.checkLabel}>{label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      {phase.name === 'steps' && step ? (
        <View style={styles.stepWrap}>
          <Text style={styles.stepCount}>Paso {phase.index + 1} de 8</Text>
          {step.optional ? <Text style={styles.optional}>Opcional</Text> : null}
          <Text style={styles.stepText}>{step.text}</Text>
        </View>
      ) : null}

      {phase.name === 'usage' ? (
        <View style={styles.usage}>
          <Text accessibilityRole="header" style={styles.phaseTitle}>
            ¿Cuántos usaste?
          </Text>
          <Text style={styles.help}>Si no usaste nada, igual podés guardar el cambio.</Text>
          {loadError ? <Text style={styles.error}>{loadError}</Text> : null}
          {inventory == null && !loadError ? (
            <ActivityIndicator color={theme.text} size="large" />
          ) : (
            <ScrollView contentContainerStyle={styles.usageList} style={styles.flex}>
              {inventory?.map((item) => {
                const used = parseCount(counts[item.id] ?? '0');
                const over = used != null && used > item.quantity;
                return (
                  <View key={item.id} style={[styles.usageRow, over && styles.usageOver]}>
                    <Text style={styles.usageName}>{item.name}</Text>
                    <Text style={[styles.stock, item.quantity === 0 && styles.warning]}>
                      Quedan {item.quantity} {item.unit}
                    </Text>
                    <QuantityControl
                      accessibilityLabel={`Cantidad usada de ${item.name}`}
                      onChange={(value) => setCounts((current) => ({ ...current, [item.id]: value }))}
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
          <Text style={styles.error}>{error ?? liveError}</Text>
        ) : null}
        {phase.name === 'usage' ? (
          <>
            <SecondaryButton accessibilityLabel="Anterior" disabled={saving} label="Anterior" onPress={goBack} />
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
                <SecondaryButton accessibilityLabel="Anterior" label="Anterior" onPress={goBack} />
              </View>
              <View style={styles.actionSlot}>
                <PrimaryButton
                  accessibilityLabel={step && phase.name === 'steps' && phase.index === STEPS.length - 1 ? 'Terminé' : 'Siguiente'}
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
    fontSize: 16,
    lineHeight: 22,
  },
  checkRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    minHeight: 52,
  },
  box: {
    alignItems: 'center',
    borderColor: theme.border,
    borderRadius: 8,
    borderWidth: 2,
    height: 32,
    justifyContent: 'center',
    width: 32,
  },
  boxChecked: {
    backgroundColor: theme.accent,
    borderColor: theme.accent,
  },
  checkMark: {
    color: theme.text,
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
    gap: 16,
    justifyContent: 'center',
    padding: 20,
  },
  stepCount: {
    color: theme.muted,
    fontSize: 18,
    fontWeight: '700',
  },
  optional: {
    color: theme.warning,
    fontSize: 18,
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
    borderColor: '#333333',
    borderRadius: 16,
    borderWidth: 2,
    gap: 8,
    padding: 12,
  },
  usageOver: {
    borderColor: theme.warning,
  },
  usageName: {
    color: theme.text,
    fontSize: 18,
    fontWeight: '700',
  },
  stock: {
    color: theme.muted,
    fontSize: 16,
  },
  warning: {
    color: theme.warning,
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
    color: theme.warning,
    fontSize: 16,
    lineHeight: 22,
  },
});
