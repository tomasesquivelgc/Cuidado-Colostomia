import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { askConfirm } from '../care/dialogs';
import {
  DIET_DISCLAIMER,
  formatDateTitle,
  MEAL_SLOTS,
  PLAN_COPY,
  reviewIsDue,
  shiftDateKey,
} from '../care/diet';
import { localDateKey } from '../care/doses';
import { PrimaryButton, ScreenHeader, SecondaryButton, TextField } from '../components/controls';
import { useHardwareBack } from '../hooks/useHardwareBack';
import { deleteMeal, newId, readDietPlan, readMeals, upsertMeal } from '../storage/diet';
import { errorMessage } from '../text';
import { theme } from '../theme';
import type { DietPlan, MealEntry, MealFeeling, MealSlot, StoolNote } from '../types';

type DietScreenProps = {
  onCancel: () => void;
  onEditPlan: () => void;
  onOpenFoods: () => void;
};

type Editor = {
  id: string;
  slot: MealSlot;
  description: string;
  stool?: StoolNote;
  gas: boolean;
  odor: boolean;
  discomfort: boolean;
  note: string;
  showFeeling: boolean;
};

const STOOL_OPTIONS: { id: StoolNote; label: string }[] = [
  { id: 'mas-duras', label: 'Más duras' },
  { id: 'habituales', label: 'Habituales' },
  { id: 'mas-liquidas', label: 'Más líquidas' },
  { id: 'no-anoto', label: 'No lo anoté' },
];

function feelingSummary(feeling: MealFeeling | undefined): string | null {
  if (!feeling) {
    return null;
  }
  const parts: string[] = [];
  const stool = STOOL_OPTIONS.find((item) => item.id === feeling.stool);
  if (stool && feeling.stool !== 'no-anoto') {
    parts.push(`heces ${stool.label.toLocaleLowerCase('es')}`);
  }
  if (feeling.gas) {
    parts.push('gas');
  }
  if (feeling.odor) {
    parts.push('olor');
  }
  if (feeling.discomfort) {
    parts.push('molestia');
  }
  if (feeling.note) {
    parts.push(feeling.note);
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

function toEditor(meal: MealEntry): Editor {
  return {
    id: meal.id,
    slot: meal.slot,
    description: meal.description,
    stool: meal.feeling?.stool,
    gas: meal.feeling?.gas === true,
    odor: meal.feeling?.odor === true,
    discomfort: meal.feeling?.discomfort === true,
    note: meal.feeling?.note ?? '',
    showFeeling: meal.feeling != null,
  };
}

export default function DietScreen({ onCancel, onEditPlan, onOpenFoods }: DietScreenProps) {
  const [date, setDate] = useState(() => localDateKey(new Date()));
  const [plan, setPlan] = useState<DietPlan | null>(null);
  const [meals, setMeals] = useState<MealEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [saving, setSaving] = useState(false);

  useHardwareBack(onCancel);

  const load = useCallback(async () => {
    const [nextPlan, nextMeals] = await Promise.all([readDietPlan(), readMeals()]);
    setPlan(nextPlan);
    setMeals(nextMeals);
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

  const today = localDateKey(new Date());
  const activePlan = plan;
  const copy = PLAN_COPY[activePlan?.kind ?? 'balanceada'];
  const due = activePlan ? reviewIsDue(activePlan, today) : false;

  function startNew(slot: MealSlot) {
    setEditor({
      id: newId(),
      slot,
      description: '',
      gas: false,
      odor: false,
      discomfort: false,
      note: '',
      showFeeling: false,
    });
  }

  async function onSaveMeal() {
    if (!editor || saving) {
      return;
    }
    const description = editor.description.trim();
    if (!description) {
      setError('Escribí qué comiste.');
      return;
    }
    const feeling: MealFeeling = {};
    if (editor.stool) {
      feeling.stool = editor.stool;
    }
    if (editor.gas) {
      feeling.gas = true;
    }
    if (editor.odor) {
      feeling.odor = true;
    }
    if (editor.discomfort) {
      feeling.discomfort = true;
    }
    const note = editor.note.trim();
    if (note) {
      feeling.note = note;
    }
    const entry: MealEntry = {
      id: editor.id,
      date,
      slot: editor.slot,
      description,
      ...(Object.keys(feeling).length > 0 ? { feeling } : {}),
    };
    setSaving(true);
    setError(null);
    try {
      await upsertMeal(entry);
      await load();
      setEditor(null);
    } catch (saveError) {
      setError(errorMessage(saveError));
    } finally {
      setSaving(false);
    }
  }

  async function onDeleteMeal(meal: MealEntry) {
    const confirmed = await askConfirm('Quitar comida', `¿Quitás “${meal.description}”?`, 'Quitar');
    if (!confirmed) {
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await deleteMeal(meal.id);
      if (editor?.id === meal.id) {
        setEditor(null);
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
      <ScreenHeader onCancel={onCancel} title="Dieta" />
      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator color={theme.text} size="large" />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.disclaimer}>{DIET_DISCLAIMER}</Text>
          <View style={styles.card}>
            <Text style={styles.kicker}>Definido con tu nutricionista</Text>
            <Text accessibilityRole="header" style={styles.planTitle}>
              {copy.title}
            </Text>
            <Text style={styles.body}>{copy.warning}</Text>
            {activePlan?.nutritionistNote ? (
              <Text style={styles.note}>{activePlan.nutritionistNote}</Text>
            ) : (
              <Text style={styles.muted}>Todavía no hay una nota de tu nutricionista.</Text>
            )}
            {due ? (
              <Text style={styles.warning}>
                Llegó la fecha de revisión de la dieta baja en fibra. Confirmá con tu nutricionista. La app no cambia el plan sola.
              </Text>
            ) : null}
            <SecondaryButton accessibilityLabel="Editar el plan" label="Editar plan" onPress={onEditPlan} />
          </View>

          <View style={styles.dayRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Día anterior"
              onPress={() => setDate((current) => shiftDateKey(current, -1))}
              style={styles.dayButton}
            >
              <Text style={styles.dayButtonText}>Anterior</Text>
            </Pressable>
            <Text style={styles.dayTitle}>{formatDateTitle(date)}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Día siguiente"
              onPress={() => setDate((current) => shiftDateKey(current, 1))}
              style={styles.dayButton}
            >
              <Text style={styles.dayButtonText}>Siguiente</Text>
            </Pressable>
          </View>

          {error ? <Text style={styles.error}>{error}</Text> : null}

          {MEAL_SLOTS.map((slot) => {
            const suggestion = activePlan?.suggestions[slot.id]?.trim() ?? '';
            const logged = meals.filter((meal) => meal.date === date && meal.slot === slot.id);
            const editing = editor?.slot === slot.id ? editor : null;
            return (
              <View key={slot.id} style={styles.card}>
                <Text accessibilityRole="header" style={styles.slotTitle}>
                  {slot.label}
                </Text>
                <Text style={styles.muted}>{suggestion || 'Sin sugerencia del plan.'}</Text>
                {logged.map((meal) => {
                  const summary = feelingSummary(meal.feeling);
                  return (
                    <View key={meal.id} style={styles.logged}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Editar ${meal.description}`}
                        onPress={() => setEditor(toEditor(meal))}
                      >
                        <Text style={styles.itemName}>{meal.description}</Text>
                        {summary ? <Text style={styles.muted}>{summary}</Text> : null}
                      </Pressable>
                      <SecondaryButton
                        accessibilityLabel={`Quitar ${meal.description}`}
                        disabled={saving}
                        label="Quitar"
                        onPress={() => {
                          void onDeleteMeal(meal);
                        }}
                      />
                    </View>
                  );
                })}
                {editing ? (
                  <View style={styles.editor}>
                    <TextField
                      accessibilityLabel={`Qué comiste en ${slot.label}`}
                      label="Qué comiste"
                      onChangeText={(description) => setEditor({ ...editing, description })}
                      value={editing.description}
                    />
                    {editing.showFeeling ? (
                      <View style={styles.feeling}>
                        <Text style={styles.label}>Heces</Text>
                        <View style={styles.chips}>
                          {STOOL_OPTIONS.map((option) => {
                            const selected = editing.stool === option.id;
                            return (
                              <Pressable
                                key={option.id}
                                accessibilityRole="button"
                                accessibilityState={{ selected }}
                                onPress={() =>
                                  setEditor({ ...editing, stool: selected ? undefined : option.id })
                                }
                                style={[styles.chip, selected && styles.chipSelected]}
                              >
                                <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{option.label}</Text>
                              </Pressable>
                            );
                          })}
                        </View>
                        <View style={styles.chips}>
                          {(
                            [
                              ['gas', 'Gas'],
                              ['odor', 'Olor'],
                              ['discomfort', 'Molestia'],
                            ] as const
                          ).map(([key, label]) => {
                            const selected = editing[key];
                            return (
                              <Pressable
                                key={key}
                                accessibilityRole="button"
                                accessibilityState={{ selected }}
                                onPress={() => setEditor({ ...editing, [key]: !selected })}
                                style={[styles.chip, selected && styles.chipSelected]}
                              >
                                <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
                              </Pressable>
                            );
                          })}
                        </View>
                        <TextField
                          accessibilityLabel="Nota de cómo te sentiste"
                          label="Nota"
                          onChangeText={(note) => setEditor({ ...editing, note })}
                          value={editing.note}
                        />
                      </View>
                    ) : (
                      <SecondaryButton
                        accessibilityLabel="Anotar cómo me sentí"
                        label="Anotar cómo me sentí"
                        onPress={() => setEditor({ ...editing, showFeeling: true })}
                      />
                    )}
                    <PrimaryButton
                      disabled={saving}
                      label={saving ? 'Guardando…' : 'Guardar comida'}
                      onPress={() => {
                        void onSaveMeal();
                      }}
                    />
                    <SecondaryButton label="Cancelar" onPress={() => setEditor(null)} />
                  </View>
                ) : (
                  <SecondaryButton
                    accessibilityLabel={`Anotar ${slot.label}`}
                    label="Anoté lo que comí"
                    onPress={() => startNew(slot.id)}
                  />
                )}
              </View>
            );
          })}

          <View style={styles.card}>
            <Text accessibilityRole="header" style={styles.slotTitle}>
              Alimentos que estoy observando
            </Text>
            <SecondaryButton
              accessibilityLabel="Abrir alimentos que estoy observando"
              label="Ver alimentos"
              onPress={onOpenFoods}
            />
          </View>
          <Text style={styles.disclaimer}>{DIET_DISCLAIMER}</Text>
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
  disclaimer: {
    color: theme.muted,
    fontSize: 15,
    lineHeight: 22,
  },
  card: {
    backgroundColor: theme.card,
    borderColor: theme.border,
    borderRadius: 16,
    borderWidth: 1,
    gap: 12,
    padding: 16,
  },
  kicker: {
    color: theme.muted,
    fontSize: 15,
    fontWeight: '700',
  },
  planTitle: {
    color: theme.text,
    fontSize: 28,
    fontWeight: '700',
  },
  slotTitle: {
    color: theme.text,
    fontSize: 22,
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
  note: {
    backgroundColor: theme.surface,
    borderRadius: 12,
    color: theme.text,
    fontSize: 17,
    lineHeight: 24,
    padding: 12,
  },
  warning: {
    backgroundColor: theme.warningTint,
    borderRadius: 12,
    color: theme.warning,
    fontSize: 17,
    fontWeight: '700',
    lineHeight: 24,
    padding: 12,
  },
  dayRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'space-between',
  },
  dayButton: {
    alignItems: 'center',
    backgroundColor: theme.card,
    borderColor: theme.border,
    borderRadius: 14,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 48,
    minWidth: 96,
    paddingHorizontal: 8,
  },
  dayButtonText: {
    color: theme.text,
    fontSize: 15,
    fontWeight: '700',
  },
  dayTitle: {
    color: theme.text,
    flex: 1,
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
  },
  logged: {
    borderColor: theme.border,
    borderTopWidth: 1,
    gap: 8,
    paddingTop: 12,
  },
  itemName: {
    color: theme.text,
    fontSize: 17,
    fontWeight: '700',
  },
  editor: {
    gap: 12,
  },
  feeling: {
    gap: 8,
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
