import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  ensurePendingReminders,
  markMedicineTaken,
  requestRemindersAgain,
  undoTakenDose,
} from '../care/actions';
import { canUndoDose, doseStatusLabel, todaysDoses, urgentSlot, type TodayDose } from '../care/doses';
import { stockLabel, stockLevel } from '../care/stock';
import { reminderPermissionState } from '../notifications/reminders';
import { loadCareData } from '../storage/records';
import { formatElapsed } from '../time/elapsed';
import { errorMessage } from '../text';
import { theme } from '../theme';
import type { InventoryItem, Medicine, StoreMeta } from '../types';
import { SecondaryButton } from '../components/controls';

type HomeScreenProps = {
  notice?: string;
  onDismissNotice: () => void;
  onAddInventory: () => void;
  onEditInventory: (itemId: string) => void;
  onAddMedicine: () => void;
  onEditMedicine: (medicineId: string) => void;
  onStartChange: () => void;
};

type Permission = 'unknown' | 'granted' | 'denied' | 'unsupported';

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

function statusColor(kind: 'ok' | 'low' | 'out' | 'pending' | 'now' | 'late' | 'taken'): string {
  if (kind === 'ok' || kind === 'taken') {
    return theme.ok;
  }
  if (kind === 'low' || kind === 'late') {
    return theme.warning;
  }
  if (kind === 'out') {
    return theme.danger;
  }
  if (kind === 'now') {
    return theme.text;
  }
  return theme.muted;
}

export default function HomeScreen({
  notice: initialNotice,
  onDismissNotice,
  onAddInventory,
  onEditInventory,
  onAddMedicine,
  onEditMedicine,
  onStartChange,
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
  const lowStock = inventory.filter((item) => stockLevel(item) !== 'ok');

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

  async function undoDose(dose: TodayDose) {
    if (busy) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await undoTakenDose(dose.medicine.id, dose.time);
      await refresh();
      setToast(`Se deshizo la toma de ${result.name}. Quedan ${result.remaining} ${result.unit}.`);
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
  const heroIsDose = urgent.length > 0;
  const heroDose = urgent.length === 1 ? urgent[0] : undefined;

  return (
    <ScrollView contentContainerStyle={styles.content} style={styles.screen}>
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

      <View style={styles.card}>
        {heroIsDose ? (
          <>
            <Text accessibilityRole="header" style={styles.cardTitle}>
              {urgent[0]?.state === 'atrasada' ? 'Toma atrasada' : 'Toma de esta hora'}
            </Text>
            <Text style={styles.heroDetail}>
              {urgent.length === 1
                ? `${heroDose?.medicine.name}. ${heroDose?.medicine.doseQuantity} ${heroDose?.medicine.unit}.`
                : urgent.map((dose) => `${dose.medicine.name}, ${dose.medicine.doseQuantity} ${dose.medicine.unit}`).join('\n')}
            </Text>
            <Text style={[styles.status, { color: urgent[0]?.state === 'atrasada' ? theme.warning : theme.text }]}>
              {urgent[0]?.state === 'atrasada' ? '! Atrasada' : '● Ahora'} · {urgent[0]?.time}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                heroDose
                  ? `Tomar ${heroDose.medicine.name}, ${heroDose.medicine.doseQuantity} ${heroDose.medicine.unit}`
                  : `Tomar todas las dosis de las ${urgent[0]?.time}`
              }
              disabled={busy}
              onPress={() => {
                void takeDoses(urgent);
              }}
              style={({ pressed }) => [styles.primary, pressed && styles.primaryPressed, busy && styles.disabled]}
            >
              <Text style={styles.primaryText}>
                {heroDose
                  ? `Tomar ${heroDose.medicine.name}, ${heroDose.medicine.doseQuantity} ${heroDose.medicine.unit}`
                  : 'Tomar todas'}
              </Text>
            </Pressable>
          </>
        ) : (
          <>
            <Text accessibilityRole="header" style={styles.cardTitle}>
              Último cambio de bolsa
            </Text>
            <Text style={styles.heroDetail}>
              {meta.lastBagChangeAt ? `Hace ${elapsed}` : 'Todavía no hay un cambio registrado.'}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Iniciar cambio de bolsa"
              onPress={onStartChange}
              style={({ pressed }) => [styles.primary, pressed && styles.primaryPressed]}
            >
              <Text style={styles.primaryText}>Iniciar cambio</Text>
            </Pressable>
          </>
        )}
      </View>

      <View style={styles.sectionHeader}>
        <Text accessibilityRole="header" style={styles.sectionTitle}>
          Medicamentos de hoy
        </Text>
      </View>
      {permission === 'denied' && medicines.length > 0 ? (
        <View style={styles.card}>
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
      {medicines.length === 0 ? (
        <View style={styles.card}>
          <Text style={styles.body}>Todavía no cargaste ningún medicamento.</Text>
          <SecondaryButton
            accessibilityLabel="Agregar el primer medicamento"
            label="Agregar el primer medicamento"
            onPress={onAddMedicine}
          />
        </View>
      ) : null}
      {medicines.length > 0 && doses.length === 0 ? (
        <View style={styles.card}>
          <Text style={styles.body}>Hoy no hay tomas programadas.</Text>
        </View>
      ) : null}
      {groups.map(([time, slot]) => {
        const due = slot.filter((dose) => dose.state === 'ahora' || dose.state === 'atrasada');
        return (
          <View key={time} style={styles.card}>
            <Text accessibilityRole="header" style={styles.groupTitle}>
              A las {time}
            </Text>
            {due.length > 1 ? (
              <SecondaryButton
                accessibilityLabel={`Tomar todos los medicamentos de las ${time}`}
                disabled={busy}
                label="Tomar todas"
                onPress={() => {
                  void takeDoses(due);
                }}
              />
            ) : null}
            {slot.map((dose) => {
              const stateKind =
                dose.state === 'tomada'
                  ? 'taken'
                  : dose.state === 'atrasada'
                    ? 'late'
                    : dose.state === 'ahora'
                      ? 'now'
                      : 'pending';
              const label = doseStatusLabel(dose.state, dose.taken);
              const undo = dose.taken != null && canUndoDose(dose.taken, nowMs);
              const canTake = dose.state === 'ahora' || dose.state === 'atrasada';
              return (
                <View key={`${dose.medicine.id}-${dose.time}`} style={styles.doseBlock}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${dose.medicine.name}, ${dose.medicine.doseQuantity} ${dose.medicine.unit}, ${label}`}
                    accessibilityHint="Editar medicamento"
                    onPress={() => onEditMedicine(dose.medicine.id)}
                  >
                    <Text style={styles.itemName}>{dose.medicine.name}</Text>
                    <Text style={styles.body}>
                      {dose.medicine.doseQuantity} {dose.medicine.unit}
                    </Text>
                    <Text style={[styles.status, { color: statusColor(stateKind) }]}>{label}</Text>
                  </Pressable>
                  {canTake ? (
                    <SecondaryButton
                      accessibilityLabel={`Tomar ${dose.medicine.name}, ${dose.medicine.doseQuantity} ${dose.medicine.unit}`}
                      disabled={busy}
                      label={`Tomar ${dose.medicine.name}`}
                      onPress={() => {
                        void takeDoses([dose]);
                      }}
                    />
                  ) : null}
                  {undo ? (
                    <SecondaryButton
                      accessibilityLabel={`Deshacer la toma de ${dose.medicine.name} de las ${dose.time}`}
                      disabled={busy}
                      label="Deshacer"
                      onPress={() => {
                        void undoDose(dose);
                      }}
                    />
                  ) : null}
                </View>
              );
            })}
          </View>
        );
      })}

      {lowStock.length > 0 ? (
        <View style={styles.section}>
          {lowStock.map((item) => {
            const level = stockLevel(item);
            const label = stockLabel(item);
            return (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityLabel={`${item.name}, quedan ${item.quantity} ${item.unit}, ${label}. Editar`}
                onPress={() => onEditInventory(item.id)}
                style={styles.alertRow}
              >
                <Text style={[styles.body, { color: level === 'out' ? theme.danger : theme.warning }]}>
                  {level === 'out' ? '×' : '!'} {item.name}: quedan {item.quantity} {item.unit}. {label}.
                </Text>
                <Text style={styles.link}>Editar</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      <View style={styles.sectionHeader}>
        <Text accessibilityRole="header" style={styles.sectionTitle}>
          Inventario
        </Text>
        {inventory.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Agregar elemento al inventario"
            onPress={onAddInventory}
            style={styles.addButton}
          >
            <Text style={styles.addButtonText}>Agregar</Text>
          </Pressable>
        ) : null}
      </View>
      {inventory.length === 0 ? (
        <View style={styles.card}>
          <Text style={styles.body}>Todavía no hay bolsas ni insumos.</Text>
          <SecondaryButton accessibilityLabel="Agregar bolsas" label="Agregar bolsas" onPress={onAddInventory} />
        </View>
      ) : (
        inventory.map((item) => {
          const level = stockLevel(item);
          const label = stockLabel(item);
          const kind = level === 'out' ? 'out' : level === 'low' ? 'low' : 'ok';
          return (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityLabel={`${item.name}, ${item.quantity} ${item.unit}, ${label}`}
              accessibilityHint="Editar elemento"
              onPress={() => onEditInventory(item.id)}
              style={styles.card}
            >
              <Text style={styles.itemName}>{item.name}</Text>
              <Text style={styles.body}>
                {item.quantity} {item.unit}
                {item.minimumQuantity > 0 ? ` · mínimo ${item.minimumQuantity}` : ''}
              </Text>
              <Text style={[styles.status, { color: statusColor(kind) }]}>
                {level === 'ok' ? '✓' : level === 'low' ? '!' : '×'} {label}
              </Text>
            </Pressable>
          );
        })
      )}
      {heroIsDose ? (
        <SecondaryButton
          accessibilityLabel="Iniciar cambio de bolsa"
          label="Iniciar cambio"
          onPress={onStartChange}
        />
      ) : null}
      {medicines.length > 0 ? (
        <SecondaryButton
          accessibilityLabel="Agregar medicamento"
          label="Agregar medicamento"
          onPress={onAddMedicine}
        />
      ) : null}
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
  toast: {
    color: theme.ok,
    fontSize: 17,
    lineHeight: 24,
  },
  errorBox: {
    backgroundColor: theme.card,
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
  section: {
    gap: 8,
  },
  alertRow: {
    backgroundColor: theme.card,
    borderRadius: 16,
    gap: 4,
    minHeight: 48,
    padding: 16,
  },
  link: {
    color: theme.text,
    fontSize: 17,
    fontWeight: '700',
  },
  card: {
    backgroundColor: theme.card,
    borderRadius: 20,
    gap: 12,
    padding: 16,
  },
  cardTitle: {
    color: theme.text,
    fontSize: 28,
    fontWeight: '700',
    lineHeight: 34,
  },
  heroDetail: {
    color: theme.text,
    fontSize: 17,
    lineHeight: 24,
  },
  sectionHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    justifyContent: 'space-between',
  },
  sectionTitle: {
    color: theme.text,
    flex: 1,
    fontSize: 22,
    fontWeight: '700',
  },
  groupTitle: {
    color: theme.text,
    fontSize: 22,
    fontWeight: '700',
  },
  itemName: {
    color: theme.text,
    fontSize: 17,
    fontWeight: '700',
  },
  body: {
    color: theme.text,
    fontSize: 17,
    lineHeight: 24,
  },
  status: {
    fontSize: 17,
    fontWeight: '700',
    lineHeight: 24,
  },
  doseBlock: {
    gap: 8,
  },
  primary: {
    alignItems: 'center',
    backgroundColor: theme.accent,
    borderRadius: 16,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  primaryPressed: {
    backgroundColor: theme.accentPressed,
  },
  primaryText: {
    color: theme.onAccent,
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
  },
  addButton: {
    alignItems: 'center',
    backgroundColor: theme.surface,
    borderRadius: 14,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 16,
  },
  addButtonText: {
    color: theme.text,
    fontSize: 17,
    fontWeight: '700',
  },
  disabled: {
    opacity: 0.45,
  },
});
