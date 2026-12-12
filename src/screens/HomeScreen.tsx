import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  ensurePendingReminders,
  markMedicineTaken,
  requestRemindersAgain,
} from '../care/actions';
import { reminderPermissionState } from '../notifications/reminders';
import { loadCareData } from '../storage/records';
import { formatElapsed } from '../time/elapsed';
import { formatDays } from '../time/schedule';
import { errorMessage } from '../text';
import { theme } from '../theme';
import type { InventoryItem, Medicine, StoreMeta } from '../types';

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
    let timeout: ReturnType<typeof setTimeout> | undefined;

    const tick = () => setNow(Date.now());
    const stop = () => {
      if (timeout) {
        clearTimeout(timeout);
      }
      if (interval) {
        clearInterval(interval);
      }
      timeout = undefined;
      interval = undefined;
    };
    const start = () => {
      stop();
      tick();
      const delay = 60_000 - (Date.now() % 60_000) || 60_000;
      timeout = setTimeout(() => {
        tick();
        interval = setInterval(tick, 60_000);
      }, delay);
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

export default function HomeScreen({
  notice: initialNotice,
  onDismissNotice,
  onAddInventory,
  onEditInventory,
  onAddMedicine,
  onEditMedicine,
  onStartChange,
}: HomeScreenProps) {
  const now = useNow();
  const [notice, setNotice] = useState(initialNotice);
  const [reloadKey, setReloadKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [meta, setMeta] = useState<StoreMeta | null>(null);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [permission, setPermission] = useState<Permission>('unknown');
  const [takingId, setTakingId] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    if (initialNotice) {
      setNotice(initialNotice);
    }
  }, [initialNotice]);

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
      } catch (error) {
        if (!active) {
          return;
        }
        setLoadError(errorMessage(error));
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

  async function onTake(medicine: Medicine) {
    if (takingId) {
      return;
    }
    setTakingId(medicine.id);
    try {
      const result = await markMedicineTaken(medicine.id);
      const data = await loadCareData();
      setMeta(data.meta);
      setInventory(data.inventory);
      setMedicines(data.medicines);
      setNotice(`Se descontó la toma de ${result.name}. Quedan ${result.remaining} ${result.unit}.`);
    } catch (error) {
      Alert.alert('No se descontó', errorMessage(error));
    } finally {
      setTakingId(null);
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
        setNotice('Los recordatorios van a sonar a la hora indicada.');
      }
    } catch (error) {
      Alert.alert('Recordatorios', errorMessage(error));
    } finally {
      setAsking(false);
    }
  }

  function dismissNotice() {
    setNotice(undefined);
    onDismissNotice();
  }

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={theme.text} size="large" />
        <Text style={styles.muted}>Cargando…</Text>
      </View>
    );
  }

  if (loadError || !meta) {
    return (
      <View style={styles.centered}>
        <Text style={styles.error}>{loadError ?? 'No se pudo abrir la memoria del teléfono.'}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Reintentar"
          onPress={() => {
            setLoading(true);
            setLoadError(null);
            setReloadKey((current) => current + 1);
          }}
          style={styles.retry}
        >
          <Text style={styles.retryText}>Reintentar</Text>
        </Pressable>
      </View>
    );
  }

  const elapsed = formatElapsed(meta.lastBagChangeAt, now);

  return (
    <View style={styles.root}>
      <View style={styles.columns}>
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Text accessibilityRole="header" style={[styles.cardTitle, styles.underlined]}>
              INVENTARIO
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Agregar elemento al inventario"
              hitSlop={8}
              onPress={onAddInventory}
              style={styles.plus}
            >
              <Text style={styles.plusText}>+</Text>
            </Pressable>
          </View>
          <ScrollView
            contentContainerStyle={styles.cardContent}
            nestedScrollEnabled
            style={styles.cardScroll}
          >
            {inventory.length === 0 ? <Text style={styles.muted}>No hay elementos.</Text> : null}
            {inventory.map((item) => (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityLabel={`${item.name}, ${item.quantity} ${item.unit}${item.quantity === 0 ? ', sin stock' : ''}`}
                accessibilityHint="Editar elemento"
                onPress={() => onEditInventory(item.id)}
                style={({ pressed }) => [styles.row, pressed && styles.pressed]}
              >
                <Text style={styles.itemName}>{item.name}</Text>
                <Text style={styles.amount}>
                  <Text style={item.quantity === 0 ? styles.warning : undefined}>{item.quantity}</Text>
                  {` ${item.unit}`}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>

        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Text
              accessibilityRole="header"
              adjustsFontSizeToFit
              minimumFontScale={0.7}
              numberOfLines={1}
              style={styles.cardTitle}
            >
              MEDICAMENTOS
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Agregar medicamento"
              hitSlop={8}
              onPress={onAddMedicine}
              style={styles.plus}
            >
              <Text style={styles.plusText}>+</Text>
            </Pressable>
          </View>
          <ScrollView
            contentContainerStyle={styles.cardContent}
            nestedScrollEnabled
            style={styles.cardScroll}
          >
            {permission === 'denied' && medicines.length > 0 ? (
              <View style={styles.permission}>
                <Text style={styles.permissionText}>
                  El recordatorio no va a sonar hasta que lo permitas.
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Pedir permiso de nuevo"
                  disabled={asking}
                  onPress={() => {
                    void onAskPermission();
                  }}
                  style={({ pressed }) => [styles.permissionButton, pressed && styles.pressed, asking && styles.disabled]}
                >
                  <Text style={styles.permissionButtonText}>
                    {asking ? 'Pidiendo permiso…' : 'Pedir permiso de nuevo'}
                  </Text>
                </Pressable>
              </View>
            ) : null}
            {medicines.length === 0 ? <Text style={styles.muted}>No hay medicamentos.</Text> : null}
            {medicines.map((medicine) => (
              <View key={medicine.id} style={styles.medicineBlock}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${medicine.name}, ${medicine.doseQuantity} ${medicine.unit}, ${formatDays(medicine)}, ${medicine.times.join(', ')}`}
                  accessibilityHint="Editar medicamento"
                  onPress={() => onEditMedicine(medicine.id)}
                  style={({ pressed }) => [pressed && styles.pressed]}
                >
                  <Text style={styles.itemName}>{medicine.name}</Text>
                  <Text style={styles.meta}>
                    {medicine.doseQuantity} {medicine.unit}
                  </Text>
                  <Text style={styles.meta}>{formatDays(medicine)}</Text>
                  <Text style={styles.meta}>{medicine.times.join(' · ')}</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Medicamento tomado: ${medicine.name}`}
                  accessibilityState={{ disabled: takingId === medicine.id }}
                  disabled={takingId != null}
                  onPress={() => {
                    void onTake(medicine);
                  }}
                  style={({ pressed }) => [
                    styles.takeButton,
                    pressed && styles.takePressed,
                    takingId != null && styles.disabled,
                  ]}
                >
                  <Text adjustsFontSizeToFit minimumFontScale={0.7} numberOfLines={2} style={styles.takeText}>
                    MEDICAMENTO TOMADO
                  </Text>
                </Pressable>
              </View>
            ))}
          </ScrollView>
        </View>
      </View>

      {notice ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Cerrar aviso"
          accessibilityLiveRegion="polite"
          onPress={dismissNotice}
          style={styles.notice}
        >
          <Text style={styles.noticeText}>{notice}</Text>
        </Pressable>
      ) : null}

      <View style={styles.bottom}>
        <Text accessibilityLabel={`Último cambio hace ${elapsed}`} style={styles.changeLabel}>
          ULTIMO CAMBIO HACE: {elapsed}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Iniciar cambio de bolsa"
          onPress={onStartChange}
          style={({ pressed }) => [styles.pill, pressed && styles.pillPressed]}
        >
          <Text style={styles.pillText}>INICIAR CAMBIO</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    backgroundColor: theme.background,
    flex: 1,
    gap: 8,
    padding: 8,
  },
  columns: {
    flex: 1,
    flexDirection: 'row',
    gap: 8,
    minHeight: 0,
  },
  card: {
    borderColor: theme.border,
    borderRadius: 24,
    borderWidth: 2,
    flex: 1,
    minHeight: 0,
    overflow: 'hidden',
  },
  cardHeader: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 52,
    paddingHorizontal: 44,
    paddingTop: 8,
  },
  cardTitle: {
    color: theme.text,
    fontSize: 15,
    fontWeight: '800',
    textAlign: 'center',
  },
  underlined: {
    borderBottomColor: theme.border,
    borderBottomWidth: 2,
    paddingBottom: 2,
  },
  plus: {
    alignItems: 'center',
    height: 44,
    justifyContent: 'center',
    position: 'absolute',
    right: 4,
    top: 4,
    width: 44,
  },
  plusText: {
    color: theme.text,
    fontSize: 32,
    includeFontPadding: false,
    lineHeight: 36,
  },
  cardScroll: {
    flex: 1,
  },
  cardContent: {
    gap: 8,
    padding: 10,
    paddingBottom: 16,
  },
  row: {
    gap: 2,
    minHeight: 48,
    justifyContent: 'center',
  },
  itemName: {
    color: theme.text,
    fontSize: 15,
    fontWeight: '700',
  },
  amount: {
    color: theme.text,
    fontSize: 15,
  },
  warning: {
    color: theme.warning,
    fontWeight: '800',
  },
  meta: {
    color: theme.muted,
    fontSize: 13,
  },
  medicineBlock: {
    borderBottomColor: '#333333',
    borderBottomWidth: 1,
    gap: 6,
    paddingBottom: 10,
  },
  takeButton: {
    alignItems: 'center',
    backgroundColor: theme.accent,
    borderRadius: 12,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 6,
    paddingVertical: 8,
  },
  takePressed: {
    backgroundColor: theme.accentPressed,
  },
  takeText: {
    color: theme.text,
    fontSize: 12,
    fontWeight: '800',
    textAlign: 'center',
  },
  permission: {
    gap: 8,
  },
  permissionText: {
    color: theme.warning,
    fontSize: 13,
    lineHeight: 18,
  },
  permissionButton: {
    alignItems: 'center',
    borderColor: theme.warning,
    borderRadius: 12,
    borderWidth: 2,
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: 8,
  },
  permissionButtonText: {
    color: theme.warning,
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
  muted: {
    color: theme.muted,
    fontSize: 14,
  },
  pressed: {
    opacity: 0.7,
  },
  disabled: {
    opacity: 0.45,
  },
  notice: {
    borderColor: theme.border,
    borderRadius: 16,
    borderWidth: 2,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  noticeText: {
    color: theme.text,
    fontSize: 15,
    lineHeight: 20,
  },
  bottom: {
    alignItems: 'center',
    flexShrink: 0,
    borderColor: theme.border,
    borderRadius: 24,
    borderWidth: 2,
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  changeLabel: {
    color: theme.text,
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 18,
  },
  pill: {
    alignItems: 'center',
    backgroundColor: theme.accent,
    borderRadius: 999,
    flexShrink: 0,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 12,
  },
  pillPressed: {
    backgroundColor: theme.accentPressed,
  },
  pillText: {
    color: theme.text,
    fontSize: 13,
    fontWeight: '800',
    textAlign: 'center',
  },
  centered: {
    alignItems: 'center',
    backgroundColor: theme.background,
    flex: 1,
    gap: 16,
    justifyContent: 'center',
    padding: 24,
  },
  error: {
    color: theme.danger,
    fontSize: 18,
    textAlign: 'center',
  },
  retry: {
    alignItems: 'center',
    borderColor: theme.border,
    borderRadius: 16,
    borderWidth: 2,
    justifyContent: 'center',
    minHeight: 52,
    paddingHorizontal: 18,
  },
  retryText: {
    color: theme.text,
    fontSize: 17,
    fontWeight: '700',
  },
});
