import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { blankDietPlan, DIET_DISCLAIMER, MEAL_SLOTS, PLAN_COPY, planError } from '../care/diet';
import { localDateKey } from '../care/doses';
import { PrimaryButton, ScreenHeader, TextField } from '../components/controls';
import { useHardwareBack } from '../hooks/useHardwareBack';
import { readDietPlan, writeDietPlan } from '../storage/diet';
import { errorMessage } from '../text';
import { theme } from '../theme';
import type { DietPlan, DietPlanKind, MealSlot } from '../types';

type DietPlanScreenProps = {
  onCancel: () => void;
  onSaved: () => void;
};

const KINDS: DietPlanKind[] = ['balanceada', 'baja-fibra', 'personalizado'];

export default function DietPlanScreen({ onCancel, onSaved }: DietPlanScreenProps) {
  const [loading, setLoading] = useState(true);
  const [plan, setPlan] = useState<DietPlan>(() => blankDietPlan());
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useHardwareBack(onCancel);

  useEffect(() => {
    let active = true;
    void readDietPlan()
      .then((stored) => {
        if (active && stored) {
          setPlan(stored);
        }
      })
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
  }, []);

  function setKind(kind: DietPlanKind) {
    setPlan((current) => {
      const next: DietPlan = { ...current, kind };
      if (kind === 'baja-fibra' && !next.reviewOn) {
        next.reviewOn = '';
      }
      if (kind !== 'baja-fibra') {
        delete next.reviewOn;
      }
      return next;
    });
  }

  function setSuggestion(slot: MealSlot, value: string) {
    setPlan((current) => ({
      ...current,
      suggestions: { ...current.suggestions, [slot]: value },
    }));
  }

  async function onSave() {
    const next: DietPlan = {
      ...plan,
      startedOn: plan.startedOn.trim(),
      nutritionistNote: plan.nutritionistNote.trim(),
      suggestions: {
        desayuno: plan.suggestions.desayuno.trim(),
        almuerzo: plan.suggestions.almuerzo.trim(),
        merienda: plan.suggestions.merienda.trim(),
        cena: plan.suggestions.cena.trim(),
      },
    };
    if (next.kind === 'baja-fibra') {
      next.reviewOn = (plan.reviewOn ?? '').trim();
    } else {
      delete next.reviewOn;
    }
    if (!next.startedOn) {
      next.startedOn = localDateKey(new Date());
    }
    const problem = planError(next);
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await writeDietPlan(next);
      onSaved();
    } catch (saveError) {
      setError(errorMessage(saveError));
      setSaving(false);
    }
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.screen}>
      <ScreenHeader onCancel={onCancel} title="Plan de comidas" />
      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator color={theme.text} size="large" />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.disclaimer}>{DIET_DISCLAIMER}</Text>
          {KINDS.map((kind) => {
            const selected = plan.kind === kind;
            const copy = PLAN_COPY[kind];
            return (
              <Pressable
                key={kind}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => setKind(kind)}
                style={[styles.choice, selected && styles.choiceSelected]}
              >
                <Text style={[styles.choiceTitle, selected && styles.choiceTitleSelected]}>{copy.title}</Text>
                <Text style={[styles.choiceBody, selected && styles.choiceTitleSelected]}>{copy.warning}</Text>
              </Pressable>
            );
          })}
          <TextField
            accessibilityLabel="Fecha de inicio, año mes día"
            label="Inicio (aaaa-mm-dd)"
            onChangeText={(startedOn) => setPlan((current) => ({ ...current, startedOn }))}
            placeholder="2026-12-15"
            value={plan.startedOn}
          />
          {plan.kind === 'baja-fibra' ? (
            <TextField
              accessibilityLabel="Fecha de revisión, año mes día"
              label="Revisión con tu nutricionista (aaaa-mm-dd)"
              onChangeText={(reviewOn) => setPlan((current) => ({ ...current, reviewOn }))}
              placeholder="2026-01-26"
              value={plan.reviewOn ?? ''}
            />
          ) : null}
          <TextField
            accessibilityLabel="Nota de la nutricionista"
            label="Nota de tu nutricionista"
            multiline
            onChangeText={(nutritionistNote) => setPlan((current) => ({ ...current, nutritionistNote }))}
            placeholder="Porciones, excepciones o lo que te indicó"
            value={plan.nutritionistNote}
          />
          {MEAL_SLOTS.map((slot) => (
            <TextField
              key={slot.id}
              accessibilityLabel={`Sugerencia de ${slot.label}`}
              label={`Sugerencia de ${slot.label.toLocaleLowerCase('es')}`}
              multiline
              onChangeText={(value) => setSuggestion(slot.id, value)}
              placeholder="Opcional. Lo que indica el plan."
              value={plan.suggestions[slot.id]}
            />
          ))}
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <PrimaryButton
            disabled={saving}
            label={saving ? 'Guardando…' : 'Guardar plan'}
            onPress={() => {
              void onSave();
            }}
          />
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
  choice: {
    backgroundColor: theme.card,
    borderColor: theme.border,
    borderRadius: 16,
    borderWidth: 1,
    gap: 6,
    padding: 16,
  },
  choiceSelected: {
    backgroundColor: theme.accent,
    borderColor: theme.accent,
  },
  choiceTitle: {
    color: theme.text,
    fontSize: 20,
    fontWeight: '700',
  },
  choiceTitleSelected: {
    color: theme.onAccent,
  },
  choiceBody: {
    color: theme.muted,
    fontSize: 16,
    lineHeight: 22,
  },
  error: {
    color: theme.danger,
    fontSize: 17,
    lineHeight: 24,
  },
});
