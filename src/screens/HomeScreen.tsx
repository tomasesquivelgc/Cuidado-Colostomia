import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  ensurePendingReminders,
  markMedicineTaken,
  requestRemindersAgain,
  undoTakenDose,
} from '../care/actions';
import { canUndoDose, doseStatusLabel, isScheduledToday, todaysDoses, urgentSlot, type TodayDose } from '../care/doses';
import { compareForRestock, stockLabel, stockLevel } from '../care/stock';
import { PrimaryButton, SecondaryButton } from '../components/controls';
import { reminderPermissionState } from '../notifications/reminders';
import { loadCareData } from '../storage/records';
import { formatElapsed } from '../time/elapsed';
import { formatScheduleSentence } from '../time/schedule';
import { errorMessage } from '../text';
import { theme } from '../theme';
import type { DoseTaken, InventoryItem, Medicine, StoreMeta } from '../types';

type HomeScreenProps = {
  notice?: string;
  onDismissNotice: () => void;
  onAddInventory: () => void;
  onEditInventory: (itemId: string) => void;
  onAddMedicine: () => void;
  onEditMedicine: (medicineId: string) => void;
  onStartChange: () => void;
  onOpenDiet: () => void;
};

type Permission = 'unknown' | 'granted' | 'denied' | 'unsupported';

type PillKind = 'ok' | 'low' | 'out' | 'pending' | 'now' | 'late' | 'taken' | 'muted';

function useNow(): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | undefined;
    const tick = () => setNow(Date.now());
    const stop = () => {
      if (interval) {
        clearInterval(interval);
      }
      interval = undefined;
    };
    const start = () => {
      stop();
      tick();
      interval = setInterval(tick, 30_000);
    };
    if (AppState.currentState === 'active') {
      start();
    }
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        start();
      } else {
        stop();
      }
    });
    return () => {
      stop();
      subscription.remove();
    };
  }, []);

  return now;
}

function formatDayTitle(date: Date): string {
  const label = date.toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'short' });
  return label.charAt(0).toLocaleUpperCase('es') + label.slice(1);
}

function pillColors(kind: PillKind): { color: string; backgroundColor: string } {
  if (kind === 'ok' || kind === 'taken') {
    return { color: theme.ok, backgroundColor: theme.okTint };
  }
  if (kind === 'low' || kind === 'late') {
    return { color: theme.warning, backgroundColor: theme.warningTint };
  }
  if (kind === 'out') {
    return { color: theme.danger, backgroundColor: theme.dangerTint };
  }
  if (kind === 'now') {
    return { color: theme.text, backgroundColor: theme.pendingTint };
  }
  return { color: theme.muted, backgroundColor: theme.pendingTint };
}

function StatusPill({ kind, label }: { kind: PillKind; label: string }) {
  const colors = pillColors(kind);
  return (
    <Text style={[styles.pill, colors]} accessibilityLabel={label}>
      {label}
    </Text>
  );
}

function stockOf(medicine: Medicine, inventory: InventoryItem[]): InventoryItem | undefined {
  return inventory.find((item) => item.id === medicine.inventoryItemId || item.medicineId === medicine.id);
}

function doseKind(dose: TodayDose): PillKind {
  if (dose.state === 'tomada') {
    return 'taken';
  }
  if (dose.state === 'atrasada') {
    return 'late';
  }
  if (dose.state === 'ahora') {
    return 'now';
  }
  return 'pending';
}

export default function HomeScreen({
  notice: initialNotice,
  onDismissNotice,
  onAddInventory,
  onEditInventory,
  onAddMedicine,
  onEditMedicine,
  onStartChange,
  onOpenDiet,
}: HomeScreenProps) {
  const nowMs = useNow();
  const now = useMemo(() => new Date(nowMs), [nowMs]);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [meta, setMeta] = useState<StoreMeta | null>(null);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [permission, setPermission] = useState<Permission>('unknown');
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    if (!initialNotice) {
      return;
    }
    setToast(initialNotice);
    onDismissNotice();
  }, [initialNotice, onDismissNotice]);

  useEffect(() => {
    if (!toast) {
      return undefined;
    }
    const timeout = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timeout);
  }, [toast]);

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const data = await loadCareData();
        if (!active) {
          return;
        }
        setMeta(data.meta);
        setInventory(data.inventory);
        setMedicines(data.medicines);
        try {
          const synced = await ensurePendingReminders();
          if (!active) {
            return;
          }
          setMedicines(synced.medicines);
          setPermission(synced.permission);
        } catch {
          if (!active) {
            return;
          }
          try {
            setPermission(await reminderPermissionState());
          } catch {
            setPermission('unsupported');
          }
        }
        setLoadError(null);
      } catch (loadFailure) {
        if (!active) {
          return;
        }
        setLoadError(errorMessage(loadFailure));
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [reloadKey]);

  useEffect(() => {
    let active = true;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') {
        return;
      }
      void ensurePendingReminders()
        .then((synced) => {
          if (!active) {
            return;
          }
          setMedicines(synced.medicines);
          setPermission(synced.permission);
        })
        .catch(() => undefined);
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  const doses = useMemo(() => todaysDoses(medicines, now), [medicines, now]);
  const urgent = useMemo(() => urgentSlot(doses), [doses]);
  const groups = useMemo(() => {
    const byTime = new Map<string, TodayDose[]>();
    for (const dose of doses) {
      const list = byTime.get(dose.time) ?? [];
      list.push(dose);
      byTime.set(dose.time, list);
    }
    return [...byTime.entries()];
  }, [doses]);
  const offToday = useMemo(
    () =>
      medicines
        .filter((medicine) => medicine.times.length === 0 || !isScheduledToday(medicine, now))
        .sort((left, right) => left.name.localeCompare(right.name, 'es')),
    [medicines, now],
  );
  const extraUndos = useMemo(() => {
    const rows: { medicine: Medicine; taken: DoseTaken }[] = [];
    for (const medicine of medicines) {
      for (const taken of medicine.dosesTaken ?? []) {
        if (!canUndoDose(taken, nowMs)) {
          continue;
        }
        const shown = doses.some(
          (dose) => dose.medicine.id === medicine.id && dose.time === taken.time && dose.taken?.takenAt === taken.takenAt,
        );
        if (!shown) {
          rows.push({ medicine, taken });
        }
      }
    }
    return rows;
  }, [doses, medicines, nowMs]);
  const orderedInventory = useMemo(() => [...inventory].sort(compareForRestock), [inventory]);
  const restockCount = inventory.filter((item) => stockLevel(item) !== 'ok').length;
  const allZero = inventory.length > 0 && inventory.every((item) => item.quantity <= 0);

  async function refresh() {
    const data = await loadCareData();
    setMeta(data.meta);
    setInventory(data.inventory);
    setMedicines(data.medicines);
  }

  async function takeDoses(list: TodayDose[]) {
    if (busy || list.length === 0) {
      return;
    }
    setBusy(true);
    setError(null);
    const done: string[] = [];
    const problems: string[] = [];
    for (const dose of list) {
      try {
        const result = await markMedicineTaken(dose.medicine.id, dose.time);
        done.push(`${result.name}, ${result.doseQuantity} ${result.unit}`);
      } catch (takeError) {
        problems.push(errorMessage(takeError));
      }
    }
    try {
      await refresh();
    } catch (refreshError) {
      problems.push(errorMessage(refreshError));
    }
    if (done.length === 1) {
      setToast(`Tomaste ${done[0]}.`);
    } else if (done.length > 1) {
      setToast(`Tomaste ${done.length} medicamentos.`);
    }
    if (problems.length > 0) {
      setError(problems.join('\n'));
    }
    setBusy(false);
  }

  async function undoDose(medicineId: string, time: string, name: string) {
    if (busy) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await undoTakenDose(medicineId, time);
      await refresh();
      setToast(`Se deshizo la toma de ${name}. Quedan ${result.remaining} ${result.unit}.`);
    } catch (undoError) {
      setError(errorMessage(undoError));
    } finally {
      setBusy(false);
    }
  }

  async function onAskPermission() {
    setAsking(true);
    try {
      const next = await requestRemindersAgain();
      const synced = await ensurePendingReminders();
      setMedicines(synced.medicines);
      setPermission(next === 'granted' ? synced.permission : next);
      if (synced.permission === 'granted') {
        setToast('Los recordatorios van a sonar a la hora indicada.');
      }
    } catch (permissionError) {
      setError(errorMessage(permissionError));
    } finally {
      setAsking(false);
    }
  }

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={theme.text} size="large" />
        <Text style={styles.body}>Cargando…</Text>
      </View>
    );
  }

  if (loadError || !meta) {
    return (
      <View style={styles.centered}>
        <Text style={styles.errorText}>{loadError ?? 'No se pudo abrir la memoria del teléfono.'}</Text>
        <SecondaryButton
          accessibilityLabel="Reintentar"
          label="Reintentar"
          onPress={() => {
            setLoading(true);
            setLoadError(null);
            setReloadKey((current) => current + 1);
          }}
        />
      </View>
    );
  }

  const elapsed = formatElapsed(meta.lastBagChangeAt, nowMs);
  const hasUrgent = urgent.length > 0;
  const urgentTime = urgent[0]?.time;
  const restockLabel = restockCount === 1 ? '1 insumo para reponer' : `${restockCount} insumos para reponer`;

  return (
    <ScrollView contentContainerStyle={styles.content} style={styles.screen}>
      <Text accessibilityRole="header" style={styles.screenTitle}>
        Hoy
      </Text>
      <Text style={styles.dateLine}>{formatDayTitle(now)}</Text>

      {toast ? (
        <Text accessibilityLiveRegion="polite" style={styles.toast}>
          {toast}
        </Text>
      ) : null}
      {error ? (
        <View style={styles.errorBox}>
          <Text accessibilityLiveRegion="assertive" style={styles.errorText}>
            {error}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Cerrar el error"
            onPress={() => setError(null)}
            style={styles.errorClose}
          >
            <Text style={styles.errorCloseText}>Cerrar</Text>
          </Pressable>
        </View>
      ) : null}
      {permission === 'denied' && medicines.length > 0 ? (
        <View style={styles.notice}>
          <Text style={styles.body}>El recordatorio no va a sonar hasta que lo permitas.</Text>
          <SecondaryButton
            accessibilityLabel="Pedir permiso de nuevo"
            disabled={asking}
            label={asking ? 'Pidiendo permiso…' : 'Pedir permiso de nuevo'}
            onPress={() => {
              void onAskPermission();
            }}
          />
        </View>
      ) : null}
      {!allZero && restockCount > 0 ? (
        <View style={styles.restock}>
          <Text style={styles.restockText}>{restockLabel}</Text>
        </View>
      ) : null}

      <View style={styles.card}>
        <Text accessibilityRole="header" style={styles.cardTitle}>
          Cambio de bolsa
        </Text>
        {meta.lastBagChangeAt ? (
          <>
            <Text style={styles.kicker}>Hace</Text>
            <Text style={styles.elapsed}>{elapsed}</Text>
          </>
        ) : (
          <Text style={styles.body}>Todavía no hay un cambio registrado.</Text>
        )}
        {hasUrgent ? (
          <SecondaryButton accessibilityLabel="Iniciar cambio de bolsa" label="Iniciar cambio" onPress={onStartChange} />
        ) : (
          <PrimaryButton accessibilityLabel="Iniciar cambio de bolsa" label="Iniciar cambio" onPress={onStartChange} />
        )}
      </View>

      <View style={styles.card}>
        <View style={styles.sectionHeader}>
          <Text accessibilityRole="header" style={styles.cardTitle}>
            Medicamentos de hoy
          </Text>
          {medicines.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Agregar medicamento"
              onPress={onAddMedicine}
              style={styles.headerAction}
            >
              <Text style={styles.headerActionText}>Agregar</Text>
            </Pressable>
          ) : null}
        </View>
        {medicines.length === 0 ? (
          <>
            <Text style={styles.body}>Todavía no cargaste ningún medicamento.</Text>
            <SecondaryButton
              accessibilityLabel="Agregar el primer medicamento"
              label="Agregar el primer medicamento"
              onPress={onAddMedicine}
            />
          </>
        ) : null}
        {medicines.length > 0 && doses.length === 0 ? (
          <Text style={styles.body}>Hoy no hay tomas programadas.</Text>
        ) : null}
        {groups.map(([time, slot]) => {
          const due = slot.filter((dose) => dose.state === 'ahora' || dose.state === 'atrasada');
          const groupIsPrimary = hasUrgent && time === urgentTime && due.length > 1;
          return (
            <View key={time} style={styles.group}>
              {slot.map((dose) => {
                const label = doseStatusLabel(dose.state, dose.taken);
                const undo = dose.taken != null && canUndoDose(dose.taken, nowMs);
                const canTake = dose.state === 'ahora' || dose.state === 'atrasada';
                const lonePrimary = hasUrgent && time === urgentTime && due.length === 1 && canTake;
                const stock = stockOf(dose.medicine, inventory);
                return (
                  <View key={`${dose.medicine.id}-${dose.time}`} style={styles.doseBlock}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${dose.time}, ${dose.medicine.name}, ${dose.medicine.doseQuantity} ${dose.medicine.unit}, ${label}`}
                      accessibilityHint="Editar medicamento"
                      onPress={() => onEditMedicine(dose.medicine.id)}
                      style={styles.doseRow}
                    >
                      <Text style={styles.doseTime}>{dose.time}</Text>
                      <View style={styles.doseBody}>
                        <Text style={styles.itemName}>{dose.medicine.name}</Text>
                        <Text style={styles.muted}>
                          {dose.medicine.doseQuantity} {dose.medicine.unit}
                          {stock ? ` · quedan ${stock.quantity} ${stock.unit}` : ''}
                        </Text>
                        <StatusPill kind={doseKind(dose)} label={label} />
                      </View>
                    </Pressable>
                    {canTake && due.length === 1 ? (
                      lonePrimary ? (
                        <PrimaryButton
                          accessibilityLabel={`Tomar ${dose.medicine.name}, ${dose.medicine.doseQuantity} ${dose.medicine.unit}`}
                          disabled={busy}
                          label="Tomar"
                          onPress={() => {
                            void takeDoses([dose]);
                          }}
                        />
                      ) : (
                        <SecondaryButton
                          accessibilityLabel={`Tomar ${dose.medicine.name}, ${dose.medicine.doseQuantity} ${dose.medicine.unit}`}
                          disabled={busy}
                          label="Tomar"
                          onPress={() => {
                            void takeDoses([dose]);
                          }}
                        />
                      )
                    ) : null}
                    {undo ? (
                      <SecondaryButton
                        accessibilityLabel={`Deshacer la toma de ${dose.medicine.name} de las ${dose.time}`}
                        disabled={busy}
                        label="Deshacer"
                        onPress={() => {
                          void undoDose(dose.medicine.id, dose.time, dose.medicine.name);
                        }}
                      />
                    ) : null}
                  </View>
                );
              })}
              {groupIsPrimary ? (
                <PrimaryButton
                  accessibilityLabel={`Tomar todos los medicamentos de las ${time}`}
                  disabled={busy}
                  label="Tomar todas"
                  onPress={() => {
                    void takeDoses(due);
                  }}
                />
              ) : null}
            </View>
          );
        })}
        {offToday.map((medicine) => {
          const stock = stockOf(medicine, inventory);
          const offLabel = medicine.times.length === 0 ? 'Sin horarios' : 'Hoy no corresponde';
          return (
            <Pressable
              key={medicine.id}
              accessibilityRole="button"
              accessibilityLabel={`${medicine.name}, ${formatScheduleSentence(medicine)}. ${offLabel}. Editar`}
              onPress={() => onEditMedicine(medicine.id)}
              style={styles.offRow}
            >
              <Text style={styles.itemName}>{medicine.name}</Text>
              <Text style={styles.muted}>{formatScheduleSentence(medicine)}</Text>
              {stock ? (
                <Text style={styles.muted}>
                  Quedan {stock.quantity} {stock.unit}
                </Text>
              ) : null}
              <StatusPill kind="muted" label={offLabel} />
            </Pressable>
          );
        })}
        {extraUndos.map(({ medicine, taken }) => (
          <View key={`${medicine.id}-${taken.takenAt}`} style={styles.doseBlock}>
            <Text style={styles.itemName}>{medicine.name}</Text>
            <Text style={styles.muted}>
              {taken.time} · {doseStatusLabel('tomada', taken)}
            </Text>
            <SecondaryButton
              accessibilityLabel={`Deshacer la toma de ${medicine.name} de las ${taken.time}`}
              disabled={busy}
              label="Deshacer"
              onPress={() => {
                void undoDose(medicine.id, taken.time, medicine.name);
              }}
            />
          </View>
        ))}
      </View>

      <View style={styles.card}>
        <View style={styles.sectionHeader}>
          <Text accessibilityRole="header" style={styles.cardTitle}>
            Inventario
          </Text>
          {inventory.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Agregar elemento al inventario"
              onPress={onAddInventory}
              style={styles.headerAction}
            >
              <Text style={styles.headerActionText}>Agregar</Text>
            </Pressable>
          ) : null}
        </View>
        {inventory.length === 0 ? (
          <>
            <Text style={styles.body}>Todavía no hay bolsas ni insumos.</Text>
            <SecondaryButton accessibilityLabel="Agregar bolsas" label="Agregar bolsas" onPress={onAddInventory} />
          </>
        ) : (
          <>
            {allZero ? (
              <Text style={styles.body}>Estos insumos están en cero. Cargá cuántos tenés.</Text>
            ) : null}
            {orderedInventory.map((item, index) => {
              const level = stockLevel(item);
              const label = stockLabel(item);
              const kind: PillKind = level === 'out' ? 'out' : level === 'low' ? 'low' : 'ok';
              const mark = level === 'ok' ? '✓' : level === 'low' ? '!' : '×';
              return (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${item.name}, ${item.quantity} ${item.unit}, ${label}`}
                  accessibilityHint="Editar elemento"
                  onPress={() => onEditInventory(item.id)}
                  style={[styles.inventoryRow, index > 0 && styles.inventoryRowBorder]}
                >
                  <View style={styles.inventoryBody}>
                    <Text style={styles.itemName}>{item.name}</Text>
                    <Text style={styles.quantity}>
                      {item.quantity} <Text style={styles.unit}>{item.unit}</Text>
                    </Text>
                    {item.minimumQuantity > 0 ? (
                      <Text style={styles.muted}>Mínimo {item.minimumQuantity}</Text>
                    ) : null}
                  </View>
                  <StatusPill kind={kind} label={`${mark} ${label}`} />
                </Pressable>
              );
            })}
          </>
        )}
      </View>

      <View style={styles.card}>
        <Text accessibilityRole="header" style={styles.cardTitle}>
          Dieta
        </Text>
        <Text style={styles.body}>El plan lo indica tu nutricionista. Acá podés seguirlo y anotar comidas.</Text>
        <SecondaryButton accessibilityLabel="Abrir la dieta" label="Ver dieta" onPress={onOpenDiet} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    backgroundColor: theme.background,
    flex: 1,
  },
  content: {
    gap: 16,
    padding: 16,
    paddingBottom: 32,
  },
  centered: {
    alignItems: 'center',
    backgroundColor: theme.background,
    flex: 1,
    gap: 16,
    justifyContent: 'center',
    padding: 24,
  },
  screenTitle: {
    color: theme.text,
    fontSize: 34,
    fontWeight: '700',
  },
  dateLine: {
    color: theme.muted,
    fontSize: 17,
    marginTop: -8,
  },
  toast: {
    backgroundColor: theme.okTint,
    borderRadius: 16,
    color: theme.ok,
    fontSize: 17,
    lineHeight: 24,
    padding: 16,
  },
  errorBox: {
    backgroundColor: theme.dangerTint,
    borderRadius: 16,
    gap: 8,
    padding: 16,
  },
  errorText: {
    color: theme.danger,
    fontSize: 17,
    lineHeight: 24,
  },
  errorClose: {
    alignSelf: 'flex-start',
    justifyContent: 'center',
    minHeight: 48,
    paddingRight: 12,
  },
  errorCloseText: {
    color: theme.text,
    fontSize: 17,
    fontWeight: '700',
  },
  notice: {
    backgroundColor: theme.card,
    borderColor: theme.border,
    borderRadius: 16,
    borderWidth: 1,
    gap: 12,
    padding: 16,
  },
  restock: {
    backgroundColor: theme.warningTint,
    borderRadius: 16,
    padding: 16,
  },
  restockText: {
    color: theme.warning,
    fontSize: 17,
    fontWeight: '700',
    lineHeight: 24,
  },
  card: {
    backgroundColor: theme.card,
    borderColor: theme.border,
    borderRadius: 16,
    borderWidth: 1,
    gap: 12,
    padding: 16,
  },
  cardTitle: {
    color: theme.text,
    flex: 1,
    fontSize: 22,
    fontWeight: '700',
  },
  kicker: {
    color: theme.muted,
    fontSize: 17,
  },
  elapsed: {
    color: theme.text,
    fontSize: 40,
    fontWeight: '700',
    lineHeight: 46,
  },
  sectionHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
  },
  headerAction: {
    alignItems: 'center',
    backgroundColor: theme.card,
    borderColor: theme.border,
    borderRadius: 14,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 16,
  },
  headerActionText: {
    color: theme.text,
    fontSize: 17,
    fontWeight: '700',
  },
  body: {
    color: theme.text,
    fontSize: 17,
    lineHeight: 24,
  },
  muted: {
    color: theme.muted,
    fontSize: 17,
    lineHeight: 24,
  },
  itemName: {
    color: theme.text,
    fontSize: 17,
    fontWeight: '700',
  },
  group: {
    gap: 12,
  },
  doseBlock: {
    gap: 8,
  },
  doseRow: {
    flexDirection: 'row',
    gap: 12,
    minHeight: 48,
  },
  doseTime: {
    color: theme.text,
    fontSize: 20,
    fontWeight: '700',
    width: 64,
  },
  doseBody: {
    flex: 1,
    gap: 4,
  },
  offRow: {
    borderColor: theme.border,
    borderTopWidth: 1,
    gap: 4,
    minHeight: 48,
    paddingTop: 12,
  },
  pill: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    fontSize: 15,
    fontWeight: '700',
    overflow: 'hidden',
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  inventoryRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    minHeight: 72,
    paddingVertical: 12,
  },
  inventoryRowBorder: {
    borderColor: theme.border,
    borderTopWidth: 1,
  },
  inventoryBody: {
    flex: 1,
    gap: 2,
  },
  quantity: {
    color: theme.text,
    fontSize: 28,
    fontWeight: '700',
  },
  unit: {
    color: theme.muted,
    fontSize: 17,
    fontWeight: '400',
  },
});
