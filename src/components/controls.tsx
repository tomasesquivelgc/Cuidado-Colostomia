import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { theme } from '../theme';

type ButtonProps = {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  accessibilityLabel?: string;
};

export function PrimaryButton({ label, onPress, disabled, accessibilityLabel }: ButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.primary,
        pressed && !disabled && styles.primaryPressed,
        disabled && styles.disabled,
      ]}
    >
      <Text style={styles.primaryText}>{label}</Text>
    </Pressable>
  );
}

export function SecondaryButton({ label, onPress, disabled, accessibilityLabel }: ButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.secondary,
        pressed && !disabled && styles.secondaryPressed,
        disabled && styles.disabled,
      ]}
    >
      <Text style={styles.secondaryText}>{label}</Text>
    </Pressable>
  );
}

export function DangerButton({ label, onPress, disabled, accessibilityLabel }: ButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.danger, pressed && !disabled && styles.dangerPressed, disabled && styles.disabled]}
    >
      <Text style={styles.dangerText}>{label}</Text>
    </Pressable>
  );
}

type FieldProps = {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  accessibilityLabel?: string;
  multiline?: boolean;
};

export function TextField({
  label,
  value,
  onChangeText,
  placeholder,
  accessibilityLabel,
  multiline,
}: FieldProps) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        accessibilityLabel={accessibilityLabel ?? label}
        autoCapitalize="sentences"
        multiline={multiline}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#7A736C"
        style={[styles.input, multiline && styles.inputMultiline]}
        textAlignVertical={multiline ? 'top' : 'center'}
        value={value}
      />
    </View>
  );
}

type QuantityProps = {
  value: string;
  onChange: (value: string) => void;
  minimum?: number;
  accessibilityLabel: string;
};

export function QuantityControl({ value, onChange, minimum = 0, accessibilityLabel }: QuantityProps) {
  const numeric = /^\d+$/.test(value) ? Number(value) : minimum;

  function setNumeric(next: number) {
    onChange(String(Math.max(minimum, next)));
  }

  return (
    <View style={styles.quantity}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Restar ${accessibilityLabel}`}
        accessibilityState={{ disabled: numeric <= minimum }}
        disabled={numeric <= minimum}
        onPress={() => setNumeric(numeric - 1)}
        style={({ pressed }) => [styles.step, pressed && styles.stepPressed, numeric <= minimum && styles.disabled]}
      >
        <Text style={styles.stepText}>−</Text>
      </Pressable>
      <TextInput
        accessibilityLabel={accessibilityLabel}
        keyboardType="number-pad"
        onChangeText={(text) => {
          if (text === '' || /^\d+$/.test(text)) {
            onChange(text);
          }
        }}
        style={styles.quantityInput}
        value={value}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Sumar ${accessibilityLabel}`}
        onPress={() => setNumeric(numeric + 1)}
        style={({ pressed }) => [styles.step, pressed && styles.stepPressed]}
      >
        <Text style={styles.stepText}>+</Text>
      </Pressable>
    </View>
  );
}

export function ScreenHeader({ title, onCancel }: { title: string; onCancel: () => void }) {
  return (
    <View style={styles.header}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Cancelar"
        onPress={onCancel}
        style={styles.headerButton}
      >
        <Text style={styles.headerButtonText}>Cancelar</Text>
      </Pressable>
      <Text accessibilityRole="header" style={styles.headerTitle}>
        {title}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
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
  secondary: {
    alignItems: 'center',
    backgroundColor: theme.card,
    borderColor: theme.border,
    borderRadius: 16,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  secondaryPressed: {
    opacity: 0.7,
  },
  secondaryText: {
    color: theme.text,
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
  },
  danger: {
    alignItems: 'center',
    backgroundColor: theme.card,
    borderColor: theme.border,
    borderRadius: 16,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 16,
  },
  dangerPressed: {
    opacity: 0.7,
  },
  dangerText: {
    color: theme.danger,
    fontSize: 17,
    fontWeight: '700',
  },
  disabled: {
    opacity: 0.45,
  },
  field: {
    gap: 8,
  },
  fieldLabel: {
    color: theme.text,
    fontSize: 17,
    fontWeight: '700',
  },
  input: {
    backgroundColor: theme.field,
    borderColor: theme.border,
    borderRadius: 14,
    borderWidth: 1,
    color: theme.text,
    fontSize: 17,
    minHeight: 52,
    paddingHorizontal: 14,
  },
  inputMultiline: {
    minHeight: 96,
    paddingTop: 12,
  },
  quantity: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  step: {
    alignItems: 'center',
    backgroundColor: theme.card,
    borderColor: theme.border,
    borderRadius: 14,
    borderWidth: 1,
    height: 48,
    justifyContent: 'center',
    width: 48,
  },
  stepPressed: {
    opacity: 0.7,
  },
  stepText: {
    color: theme.text,
    fontSize: 28,
    lineHeight: 32,
  },
  quantityInput: {
    backgroundColor: theme.field,
    borderColor: theme.border,
    borderRadius: 14,
    borderWidth: 1,
    color: theme.text,
    flex: 1,
    fontSize: 22,
    fontWeight: '700',
    minHeight: 48,
    minWidth: 64,
    textAlign: 'center',
  },
  header: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 56,
  },
  headerButton: {
    alignItems: 'center',
    justifyContent: 'center',
    left: 0,
    minHeight: 48,
    minWidth: 96,
    paddingHorizontal: 4,
    position: 'absolute',
    zIndex: 1,
  },
  headerButtonText: {
    color: theme.text,
    fontSize: 17,
    fontWeight: '700',
  },
  headerTitle: {
    color: theme.text,
    fontSize: 20,
    fontWeight: '700',
    paddingHorizontal: 104,
    textAlign: 'center',
  },
});
