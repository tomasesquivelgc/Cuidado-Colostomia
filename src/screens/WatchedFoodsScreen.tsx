import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { askConfirm } from '../care/dialogs';
import {
  FOOD_REASONS,
  FOOD_STATUSES,
  reasonLabel,
  statusLabel,
  WATCHED_FOOD_NOTE,
} from '../care/diet';
import { PrimaryButton, ScreenHeader, SecondaryButton, TextField } from '../components/controls';
import { useHardwareBack } from '../hooks/useHardwareBack';
import { deleteWatchedFood, newId, readWatchedFoods, upsertWatchedFood } from '../storage/diet';
import { errorMessage } from '../text';
import { theme } from '../theme';
import type { WatchedFood, WatchedFoodReason, WatchedFoodStatus } from '../types';

type WatchedFoodsScreenProps = {
  onCancel: () => void;
};

type Draft = {
  id: string;
  name: string;
  reason: WatchedFoodReason | null;
  status: WatchedFoodStatus;
  note: string;
};

function emptyDraft(): Draft {
  return { id: newId(), name: '', reason: null, status: 'en-prueba', note: '' };
}

export default function WatchedFoodsScreen({ onCancel }: WatchedFoodsScreenProps) {
  const [foods, setFoods] = useState<WatchedFood[]>([]);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useHardwareBack(onCancel);

  const load = useCallback(async () => {
    setFoods(await readWatchedFoods());
  }, []);

  useEffect(() => {
    let active = true;
    void load()
      .catch((reason: unknown) => {
        if (active) {
          setError(errorMessage(reason));
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [load]);

  async function onSave() {
    if (!draft.reason) {
      setError('Elegí un motivo.');
      return;
    }
    if (!draft.name.trim()) {
      setError('Escribí el alimento.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await upsertWatchedFood({
        id: draft.id,
        name: draft.name.trim(),
        reason: draft.reason,
        status: draft.status,
        note: draft.note.trim(),
      });
      await load();
      setDraft(emptyDraft());
    } catch (saveError) {
      setError(errorMessage(saveError));
    } finally {
      setSaving(false);
    }
  }

  async function onDelete(food: WatchedFood) {
    const confirmed = await askConfirm('Quitar alimento', `¿Quitás ${food.name} de la lista?`, 'Quitar');
    if (!confirmed) {
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await deleteWatchedFood(food.id);
      if (draft.id === food.id) {
        setDraft(emptyDraft());
      }
      await load();
    } catch (deleteError) {
      setError(errorMessage(deleteError));
    } finally {
      setSaving(false);
    }
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.screen}>
      <ScreenHeader onCancel={onCancel} title="Alimentos" />
      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator color={theme.text} size="large" />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.note}>{WATCHED_FOOD_NOTE}</Text>
          {foods.length === 0 ? <Text style={styles.body}>La lista empieza vacía. Cargá solo lo que estás probando.</Text> : null}
          {foods.map((food) => (
            <View key={food.id} style={styles.card}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Editar ${food.name}`}
                onPress={() =>
                  setDraft({
                    id: food.id,
                    name: food.name,
                    reason: food.reason,
                    status: food.status,
                    note: food.note,
                  })
                }
              >
                <Text style={styles.itemName}>{food.name}</Text>
                <Text style={styles.muted}>
                  {reasonLabel(food.reason)} · {statusLabel(food.status)}
                </Text>
                {food.note ? <Text style={styles.muted}>{food.note}</Text> : null}
              </Pressable>
              <SecondaryButton
                accessibilityLabel={`Quitar ${food.name}`}
                disabled={saving}
                label="Quitar"
                onPress={() => {
                  void onDelete(food);
                }}
              />
            </View>
          ))}

          <View style={styles.card}>
            <Text accessibilityRole="header" style={styles.formTitle}>
              {foods.some((food) => food.id === draft.id) ? 'Editar alimento' : 'Agregar alimento'}
            </Text>
            <TextField
              accessibilityLabel="Nombre del alimento"
              label="Alimento"
              onChangeText={(name) => setDraft((current) => ({ ...current, name }))}
              value={draft.name}
            />
            <Text style={styles.label}>Motivo</Text>
            <View style={styles.chips}>
              {FOOD_REASONS.map((reason) => {
                const selected = draft.reason === reason.id;
                return (
                  <Pressable
                    key={reason.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => setDraft((current) => ({ ...current, reason: reason.id }))}
                    style={[styles.chip, selected && styles.chipSelected]}
                  >
                    <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{reason.label}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={styles.label}>Estado</Text>
            <View style={styles.chips}>
              {FOOD_STATUSES.map((status) => {
                const selected = draft.status === status.id;
                return (
                  <Pressable
                    key={status.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => setDraft((current) => ({ ...current, status: status.id }))}
                    style={[styles.chip, selected && styles.chipSelected]}
                  >
                    <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{status.label}</Text>
                  </Pressable>
                );
              })}
            </View>
            <TextField
              accessibilityLabel="Nota del alimento"
              label="Nota"
              onChangeText={(note) => setDraft((current) => ({ ...current, note }))}
              value={draft.note}
            />
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <PrimaryButton
              disabled={saving}
              label={saving ? 'Guardando…' : 'Guardar alimento'}
              onPress={() => {
                void onSave();
              }}
            />
          </View>
        </ScrollView>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: {
    backgroundColor: theme.background,
    flex: 1,
  },
  centered: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
  },
  content: {
    gap: 16,
    padding: 16,
    paddingBottom: 40,
  },
  note: {
    color: theme.text,
    fontSize: 17,
    lineHeight: 24,
  },
  body: {
    color: theme.muted,
    fontSize: 17,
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
  itemName: {
    color: theme.text,
    fontSize: 17,
    fontWeight: '700',
  },
  muted: {
    color: theme.muted,
    fontSize: 17,
    lineHeight: 24,
  },
  formTitle: {
    color: theme.text,
    fontSize: 22,
    fontWeight: '700',
  },
  label: {
    color: theme.text,
    fontSize: 17,
    fontWeight: '700',
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    alignItems: 'center',
    backgroundColor: theme.card,
    borderColor: theme.border,
    borderRadius: 14,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 12,
  },
  chipSelected: {
    backgroundColor: theme.accent,
    borderColor: theme.accent,
  },
  chipText: {
    color: theme.text,
    fontSize: 15,
    fontWeight: '700',
  },
  chipTextSelected: {
    color: theme.onAccent,
  },
  error: {
    color: theme.danger,
    fontSize: 17,
    lineHeight: 24,
  },
});
