import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { removeLinkedMedicine, submitMedicine } from '../care/actions';
import { askConfirm, askLinkedDelete } from '../care/dialogs';
import { parseCount } from '../care/stock';
import { DangerButton, PrimaryButton, QuantityControl, ScreenHeader, SecondaryButton, TextField } from '../components/controls';
import { TimePicker } from '../components/TimePicker';
import { useHardwareBack } from '../hooks/useHardwareBack';
import { loadCareData } from '../storage/records';
import { formatClock, formatScheduleSentence, uniqueSortedTimes, WEEKDAYS } from '../time/schedule';
import { errorMessage } from '../text';
import { theme } from '../theme';
import type { Medicine, WeekdayId } from '../types';

type MedicineFormScreenProps = {
  medicineId?: string;
  onCancel: () => void;
  onSaved: (notice: string) => void;
};

export default function MedicineFormScreen({ medicineId, onCancel, onSaved }: MedicineFormScreenProps) {
  const [loading, setLoading] = useState(Boolean(medicineId));
  const [medicine, setMedicine] = useState<Medicine | null>(null);
  const [missing, setMissing] = useState(false);
  const [name, setName] = useState('');
  const [dose, setDose] = useState('1');
  const [unit, setUnit] = useState('unidad');
  const [stock, setStock] = useState('0');
  const [minimum, setMinimum] = useState('0');
  const [times, setTimes] = useState<string[]>([]);
  const [everyDay, setEveryDay] = useState(true);
  const [weekdays, setWeekdays] = useState<WeekdayId[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [hour, setHour] = useState(8);
  const [minute, setMinute] = useState(0);
  const [pickerError, setPickerError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useHardwareBack(onCancel);

  useEffect(() => {
    if (!medicineId) {
      return;
    }
    let active = true;
    void loadCareData()
      .then((data) => {
        if (!active) {
          return;
        }
        const found = data.medicines.find((entry) => entry.id === medicineId) ?? null;
        setMedicine(found);
        if (!found) {
          setMissing(true);
          setError('No se encontró el medicamento.');
          return;
        }
        const linked = data.inventory.find(
          (item) => item.id === found.inventoryItemId || item.medicineId === found.id,
        );
        setName(found.name);
        setDose(String(found.doseQuantity));
        setUnit(found.unit);
        setStock(String(linked?.quantity ?? 0));
        setMinimum(String(linked?.minimumQuantity ?? 0));
        setTimes(found.times);
        setEveryDay(found.everyDay);
        setWeekdays(found.weekdays);
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(errorMessage(loadError));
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
  }, [medicineId]);

  function toggleDay(day: WeekdayId) {
    setWeekdays((current) =>
      current.includes(day) ? current.filter((item) => item !== day) : [...current, day],
    );
  }

  function toggleEveryDay(next: boolean) {
    setEveryDay(next);
    if (!next && weekdays.length === 0) {
      setWeekdays(WEEKDAYS.map((day) => day.id));
    }
  }

  function addTime() {
    const value = formatClock(hour, minute);
    if (times.includes(value)) {
      setPickerError('Ese horario ya está.');
      return;
    }
    setTimes((current) => uniqueSortedTimes([...current, value]));
    setPickerError(null);
    setPickerOpen(false);
  }

  async function onSave() {
    const doseQuantity = parseCount(dose);
    const stockQuantity = parseCount(stock);
    const minimumQuantity = parseCount(minimum);
    if (!name.trim()) {
      setError('Escribí un nombre.');
      return;
    }
    if (doseQuantity == null || doseQuantity <= 0) {
      setError('La cantidad por toma tiene que ser un entero mayor a 0.');
      return;
    }
    if (stockQuantity == null) {
      setError('La cantidad en el inventario tiene que ser un entero mayor o igual a 0.');
      return;
    }
    if (minimumQuantity == null) {
      setError('El mínimo tiene que ser un entero mayor o igual a 0.');
      return;
    }
    if (times.length === 0) {
      setError('Agregá al menos un horario.');
      return;
    }
    if (!everyDay && weekdays.length === 0) {
      setError('Elegí al menos un día.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const notice = await submitMedicine({
        id: medicine?.id,
        name,
        doseQuantity,
        unit,
        times,
        everyDay,
        weekdays,
        stockQuantity,
        minimumQuantity,
        notes: medicine?.notes,
      });
      onSaved(notice);
    } catch (saveError) {
      setError(errorMessage(saveError));
      setSaving(false);
    }
  }

  async function onDelete() {
    if (!medicine || saving) {
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const data = await loadCareData();
      const current = data.medicines.find((entry) => entry.id === medicine.id) ?? medicine;
      const hasRow = data.inventory.some(
        (item) => item.id === current.inventoryItemId || item.medicineId === current.id,
      );
      if (hasRow) {
        const choice = await askLinkedDelete();
        if (choice === 'cancel') {
          setSaving(false);
          return;
        }
        await removeLinkedMedicine(current.id, choice === 'delete-stock');
      } else {
        const confirmed = await askConfirm('Eliminar medicamento', `¿Eliminás ${current.name}?`, 'Eliminar');
        if (!confirmed) {
          setSaving(false);
          return;
        }
        await removeLinkedMedicine(current.id, false);
      }
      onSaved('El medicamento se eliminó.');
    } catch (deleteError) {
      setError(errorMessage(deleteError));
      setSaving(false);
    }
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.screen}>
      <ScreenHeader onCancel={onCancel} title={medicineId ? 'Editar medicamento' : 'Nuevo medicamento'} />
      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator color={theme.text} size="large" />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <TextField
            accessibilityLabel="Nombre del medicamento"
            label="Nombre"
            onChangeText={setName}
            placeholder="Por ejemplo, paracetamol"
            value={name}
          />
          <View style={styles.field}>
            <Text style={styles.label}>Cantidad por toma</Text>
            <QuantityControl
              accessibilityLabel="Cantidad por toma"
              minimum={1}
              onChange={setDose}
              value={dose}
            />
          </View>
          <TextField
            accessibilityLabel="Unidad"
            label="Unidad"
            onChangeText={setUnit}
            placeholder="unidad, pastilla, ml"
            value={unit}
          />
          <View style={styles.field}>
            <Text style={styles.label}>Horarios</Text>
            {times.map((time) => (
              <View key={time} style={styles.timeRow}>
                <Text style={styles.timeValue}>{time}</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Quitar horario ${time}`}
                  onPress={() => setTimes((current) => current.filter((item) => item !== time))}
                  style={styles.removeTime}
                >
                  <Text style={styles.removeTimeText}>Quitar</Text>
                </Pressable>
              </View>
            ))}
            <Text style={styles.help}>
              {formatScheduleSentence({ everyDay, weekdays, times })}
            </Text>
            <SecondaryButton
              accessibilityLabel="Agregar horario"
              label="Agregar horario"
              onPress={() => {
                setPickerError(null);
                setPickerOpen(true);
              }}
            />
          </View>
          <View style={styles.switchRow}>
            <Text style={styles.label}>Todos los días</Text>
            <Switch
              accessibilityLabel="Se toma todos los días"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              onValueChange={toggleEveryDay}
              thumbColor={theme.onAccent}
              trackColor={{ false: '#C4B8A8', true: theme.ok }}
              value={everyDay}
            />
          </View>
          {everyDay ? null : (
            <View style={styles.field}>
              <Text style={styles.label}>Días</Text>
              <View style={styles.days}>
                {WEEKDAYS.map((day) => {
                  const selected = weekdays.includes(day.id);
                  return (
                    <Pressable
                      key={day.id}
                      accessibilityRole="button"
                      accessibilityLabel={day.label}
                      accessibilityState={{ selected }}
                      onPress={() => toggleDay(day.id)}
                      style={[styles.day, selected && styles.daySelected]}
                    >
                      <Text style={[styles.dayText, selected && styles.dayTextSelected]}>
                        {selected ? `✓ ${day.short}` : day.short}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}
          <View style={styles.field}>
            <Text style={styles.label}>
              {medicine ? 'Cantidad en el inventario' : 'Cantidad inicial en el inventario'}
            </Text>
            <QuantityControl
              accessibilityLabel="Cantidad en el inventario"
              onChange={setStock}
              value={stock}
            />
          </View>
          <View style={styles.field}>
            <Text style={styles.label}>Mínimo en el inventario</Text>
            <QuantityControl
              accessibilityLabel="Cantidad mínima en el inventario"
              onChange={setMinimum}
              value={minimum}
            />
          </View>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <PrimaryButton
            disabled={saving || missing || (Boolean(medicineId) && !medicine)}
            label={saving ? 'Guardando…' : 'Guardar'}
            onPress={() => {
              void onSave();
            }}
          />
          {medicine ? (
            <DangerButton
              accessibilityLabel={`Eliminar ${medicine.name}`}
              disabled={saving}
              label="Eliminar"
              onPress={() => {
                void onDelete();
              }}
            />
          ) : null}
        </ScrollView>
      )}
      <TimePicker
        error={pickerError}
        hour={hour}
        minute={minute}
        onChangeHour={setHour}
        onChangeMinute={setMinute}
        onClose={() => setPickerOpen(false)}
        onConfirm={addTime}
        visible={pickerOpen}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: {
    backgroundColor: theme.background,
    flex: 1,
  },
  content: {
    gap: 18,
    padding: 16,
    paddingBottom: 40,
  },
  field: {
    gap: 8,
  },
  label: {
    color: theme.text,
    fontSize: 17,
    fontWeight: '700',
  },
  help: {
    color: theme.muted,
    fontSize: 17,
    lineHeight: 24,
  },
  timeRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: 48,
  },
  timeValue: {
    color: theme.text,
    fontSize: 22,
    fontWeight: '700',
  },
  removeTime: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    minWidth: 72,
  },
  removeTimeText: {
    color: theme.danger,
    fontSize: 17,
    fontWeight: '700',
  },
  switchRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: 48,
  },
  days: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  day: {
    alignItems: 'center',
    backgroundColor: theme.field,
    borderColor: theme.border,
    borderRadius: 14,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 48,
    minWidth: 72,
    paddingHorizontal: 10,
  },
  daySelected: {
    backgroundColor: theme.accent,
    borderColor: theme.accent,
  },
  dayText: {
    color: theme.text,
    fontSize: 17,
    fontWeight: '700',
  },
  dayTextSelected: {
    color: theme.onAccent,
  },
  error: {
    color: theme.danger,
    fontSize: 17,
    lineHeight: 24,
  },
  centered: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
  },
});
