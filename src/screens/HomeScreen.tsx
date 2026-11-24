import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { ensureStore, listInventory, listMeals, listMedicines, recordStorageCheck } from '../storage/records';
import type { StoreMeta } from '../types';

type Counts = {
  inventory: number;
  meals: number;
  medicines: number;
};

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; meta: StoreMeta; counts: Counts };

const sections: { key: keyof Counts; title: string; detail: string }[] = [
  {
    key: 'inventory',
    title: 'Inventario de enfermería',
    detail: 'Insumos, cantidades e instrucciones de uso.',
  },
  {
    key: 'meals',
    title: 'Calendario de comidas',
    detail: 'Qué conviene comer en cada momento del día.',
  },
  {
    key: 'medicines',
    title: 'Medicinas del día',
    detail: 'Tomas y horarios para no saltearse ninguna.',
  },
];

function formatWhen(iso: string): string {
  return new Intl.DateTimeFormat('es-AR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(iso));
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'No se pudo usar la memoria del teléfono.';
}

export default function HomeScreen() {
  const [load, setLoad] = useState<LoadState>({ status: 'loading' });
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function loadStore() {
      try {
        const meta = await ensureStore();
        const [inventory, meals, medicines] = await Promise.all([
          listInventory(),
          listMeals(),
          listMedicines(),
        ]);
        if (!active) {
          return;
        }
        setLoad({
          status: 'ready',
          meta,
          counts: {
            inventory: inventory.length,
            meals: meals.length,
            medicines: medicines.length,
          },
        });
      } catch (error) {
        if (!active) {
          return;
        }
        setLoad({ status: 'error', message: errorMessage(error) });
      }
    }

    void loadStore();
    return () => {
      active = false;
    };
  }, []);

  async function onCheck() {
    setChecking(true);
    setCheckError(null);
    try {
      const meta = await recordStorageCheck();
      setLoad((current) =>
        current.status === 'ready' ? { ...current, meta } : current,
      );
    } catch (error) {
      setCheckError(errorMessage(error));
    } finally {
      setChecking(false);
    }
  }

  if (load.status === 'loading') {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#0F6E56" />
        <Text style={styles.loadingText}>Preparando la memoria local…</Text>
      </View>
    );
  }

  if (load.status === 'error') {
    return (
      <View style={styles.centered}>
        <Text style={styles.title}>ColostoCare</Text>
        <Text style={styles.errorText}>{load.message}</Text>
      </View>
    );
  }

  const { meta, counts } = load;

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.kicker}>En este teléfono</Text>
      <Text style={styles.title}>ColostoCare</Text>
      <Text style={styles.lead}>
        Inventario, comidas y medicinas se guardan en la memoria del dispositivo. Nada se envía a un servidor.
      </Text>

      <View style={styles.statusCard}>
        <Text style={styles.statusTitle}>Memoria local activa</Text>
        <Text style={styles.statusBody}>
          Lista desde el {formatWhen(meta.initializedAt)}.
        </Text>
        {meta.lastCheckedAt ? (
          <Text style={styles.statusBody}>
            Último guardado comprobado: {formatWhen(meta.lastCheckedAt)}.
          </Text>
        ) : null}
      </View>

      {sections.map((section) => (
        <View key={section.key} style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>{section.title}</Text>
            <Text style={styles.count}>{counts[section.key]}</Text>
          </View>
          <Text style={styles.sectionDetail}>{section.detail}</Text>
        </View>
      ))}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Comprobar que los datos se guardan en el teléfono"
        disabled={checking}
        onPress={() => {
          void onCheck();
        }}
        style={({ pressed }) => [
          styles.button,
          pressed && styles.buttonPressed,
          checking && styles.buttonDisabled,
        ]}
      >
        <Text style={styles.buttonText}>
          {checking ? 'Guardando…' : 'Comprobar que se guarda'}
        </Text>
      </Pressable>
      {checkError ? <Text style={styles.errorText}>{checkError}</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 16,
  },
  content: {
    alignSelf: 'center',
    gap: 16,
    maxWidth: 520,
    paddingBottom: 32,
    paddingHorizontal: 24,
    paddingTop: 12,
    width: '100%',
  },
  kicker: {
    color: '#0F6E56',
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  title: {
    color: '#16302B',
    fontSize: 36,
    fontWeight: '700',
    lineHeight: 42,
  },
  lead: {
    color: '#4E655E',
    fontSize: 18,
    lineHeight: 26,
  },
  loadingText: {
    color: '#4E655E',
    fontSize: 18,
  },
  statusCard: {
    backgroundColor: '#E7F5F0',
    borderRadius: 16,
    padding: 18,
    gap: 6,
  },
  statusTitle: {
    color: '#0F6E56',
    fontSize: 18,
    fontWeight: '700',
  },
  statusBody: {
    color: '#16302B',
    fontSize: 16,
    lineHeight: 22,
  },
  section: {
    backgroundColor: '#FFFFFF',
    borderColor: '#D5E2DC',
    borderRadius: 16,
    borderWidth: 1,
    padding: 18,
    gap: 8,
  },
  sectionHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
  },
  sectionTitle: {
    color: '#16302B',
    flex: 1,
    fontSize: 18,
    fontWeight: '700',
  },
  sectionDetail: {
    color: '#4E655E',
    fontSize: 16,
    lineHeight: 22,
  },
  count: {
    color: '#0F6E56',
    fontSize: 20,
    fontWeight: '700',
  },
  button: {
    alignItems: 'center',
    backgroundColor: '#0F6E56',
    borderRadius: 14,
    marginTop: 8,
    minHeight: 52,
    justifyContent: 'center',
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  buttonPressed: {
    backgroundColor: '#0C5A46',
  },
  buttonDisabled: {
    opacity: 0.7,
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '700',
  },
  errorText: {
    color: '#8C2F2F',
    fontSize: 16,
    lineHeight: 22,
    textAlign: 'center',
  },
});
