import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { PrimaryButton, SecondaryButton } from './controls';
import { formatClock } from '../time/schedule';
import { theme } from '../theme';

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const MINUTES = Array.from({ length: 60 }, (_, minute) => minute);

type TimePickerProps = {
  visible: boolean;
  hour: number;
  minute: number;
  error?: string | null;
  onChangeHour: (hour: number) => void;
  onChangeMinute: (minute: number) => void;
  onConfirm: () => void;
  onClose: () => void;
};

export function TimePicker({
  visible,
  hour,
  minute,
  error,
  onChangeHour,
  onChangeMinute,
  onConfirm,
  onClose,
}: TimePickerProps) {
  return (
    <Modal animationType="slide" onRequestClose={onClose} transparent visible={visible}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <Text accessibilityRole="header" style={styles.title}>
            Elegí la hora
          </Text>
          <Text accessibilityLabel={`Hora seleccionada ${formatClock(hour, minute)}`} style={styles.preview}>
            {formatClock(hour, minute)}
          </Text>
          <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
            <Text style={styles.section}>Hora</Text>
            <View style={styles.wrap}>
              {HOURS.map((value) => (
                <Pressable
                  key={value}
                  accessibilityRole="button"
                  accessibilityLabel={`Hora ${formatClock(value, 0).slice(0, 2)}`}
                  accessibilityState={{ selected: value === hour }}
                  onPress={() => onChangeHour(value)}
                  style={[styles.chip, value === hour && styles.chipSelected]}
                >
                  <Text style={[styles.chipText, value === hour && styles.chipTextSelected]}>
                    {String(value).padStart(2, '0')}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.section}>Minutos</Text>
            <ScrollView
              horizontal
              nestedScrollEnabled
              showsHorizontalScrollIndicator
              contentContainerStyle={styles.minuteRow}
            >
              {MINUTES.map((value) => (
                <Pressable
                  key={value}
                  accessibilityRole="button"
                  accessibilityLabel={`${value} minutos`}
                  accessibilityState={{ selected: value === minute }}
                  onPress={() => onChangeMinute(value)}
                  style={[styles.minuteChip, value === minute && styles.chipSelected]}
                >
                  <Text style={[styles.chipText, value === minute && styles.chipTextSelected]}>
                    {String(value).padStart(2, '0')}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </ScrollView>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <PrimaryButton accessibilityLabel="Agregar horario" label="Agregar horario" onPress={onConfirm} />
          <SecondaryButton accessibilityLabel="Cancelar horario" label="Cancelar" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    backgroundColor: 'rgba(28, 25, 23, 0.82)',
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: theme.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    gap: 12,
    maxHeight: '90%',
    padding: 16,
  },
  title: {
    color: theme.text,
    fontSize: 22,
    fontWeight: '700',
    textAlign: 'center',
  },
  preview: {
    color: theme.text,
    fontSize: 40,
    fontWeight: '700',
    textAlign: 'center',
  },
  scroll: {
    gap: 8,
    paddingBottom: 8,
  },
  section: {
    color: theme.text,
    fontSize: 17,
    fontWeight: '700',
  },
  wrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  chip: {
    alignItems: 'center',
    backgroundColor: theme.surface,
    borderColor: theme.border,
    borderRadius: 12,
    borderWidth: 1,
    justifyContent: 'center',
    margin: 4,
    minHeight: 48,
    minWidth: 48,
  },
  minuteRow: {
    gap: 8,
    paddingVertical: 4,
  },
  minuteChip: {
    alignItems: 'center',
    backgroundColor: theme.surface,
    borderColor: theme.border,
    borderRadius: 12,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 48,
    minWidth: 48,
  },
  chipSelected: {
    backgroundColor: theme.text,
  },
  chipText: {
    color: theme.text,
    fontSize: 17,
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
