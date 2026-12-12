import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { removeInventoryItem, removeLinkedMedicine, submitInventory } from '../care/actions';
import { askConfirm, askLinkedDelete } from '../care/dialogs';
import { parseCount } from '../care/stock';
import { DangerButton, PrimaryButton, QuantityControl, ScreenHeader, TextField } from '../components/controls';
import { useHardwareBack } from '../hooks/useHardwareBack';
import { findMedicineForItem, loadCareData } from '../storage/records';
import { errorMessage } from '../text';
import { theme } from '../theme';
import type { InventoryItem } from '../types';

type InventoryFormScreenProps = {
  itemId?: string;
  onCancel: () => void;
  onSaved: (notice?: string) => void;
};

export default function InventoryFormScreen({ itemId, onCancel, onSaved }: InventoryFormScreenProps) {
  const [loading, setLoading] = useState(Boolean(itemId));
  const [item, setItem] = useState<InventoryItem | null>(null);
  const [name, setName] = useState('');
  const [unit, setUnit] = useState('unidad');
  const [quantity, setQuantity] = useState('0');
  const [minimum, setMinimum] = useState('0');
  const [instructions, setInstructions] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useHardwareBack(onCancel);

  useEffect(() => {
    if (!itemId) {
      return;
    }
    let active = true;
    void loadCareData()
      .then((data) => {
        if (!active) {
          return;
        }
        const found = data.inventory.find((entry) => entry.id === itemId) ?? null;
        setItem(found);
        if (found) {
          setName(found.name);
          setUnit(found.unit);
          setQuantity(String(found.quantity));
          setMinimum(String(found.minimumQuantity));
          setInstructions(found.instructions);
        } else {
          setError('No se encontró el elemento.');
        }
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
  }, [itemId]);

  async function onSave() {
    const parsed = parseCount(quantity);
    const parsedMinimum = parseCount(minimum);
    if (!name.trim()) {
      setError('Escribí un nombre.');
      return;
    }
    if (parsed == null) {
      setError('La cantidad tiene que ser un entero mayor o igual a 0.');
      return;
    }
    if (parsedMinimum == null) {
      setError('El mínimo tiene que ser un entero mayor o igual a 0.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const notice = await submitInventory({
        id: item?.id,
        name,
        unit,
        quantity: parsed,
        minimumQuantity: parsedMinimum,
        instructions,
      });
      onSaved(notice);
    } catch (saveError) {
      setError(errorMessage(saveError));
      setSaving(false);
    }
  }

  async function onDelete() {
    if (!item || saving) {
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const data = await loadCareData();
      const current = data.inventory.find((entry) => entry.id === item.id) ?? item;
      const linked = findMedicineForItem(current, data.medicines);
      if (linked) {
        const choice = await askLinkedDelete();
        if (choice === 'cancel') {
          setSaving(false);
          return;
        }
        await removeLinkedMedicine(linked.id, choice === 'delete-stock');
      } else {
        const confirmed = await askConfirm(
          'Eliminar del inventario',
          `¿Eliminás ${current.name}?`,
          'Eliminar',
        );
        if (!confirmed) {
          setSaving(false);
          return;
        }
        await removeInventoryItem(current, data.medicines);
      }
      onSaved('Se actualizó el inventario.');
    } catch (deleteError) {
      setError(errorMessage(deleteError));
      setSaving(false);
    }
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.screen}
    >
      <ScreenHeader onCancel={onCancel} title={itemId ? 'Editar elemento' : 'Nuevo elemento'} />
      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator color={theme.text} size="large" />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <TextField
            accessibilityLabel="Nombre del elemento"
            label="Nombre"
            onChangeText={setName}
            placeholder="Por ejemplo, gasas"
            value={name}
          />
          <TextField
            accessibilityLabel="Unidad"
            label="Unidad"
            onChangeText={setUnit}
            placeholder="unidad"
            value={unit}
          />
          <View style={styles.field}>
            <Text style={styles.label}>Cantidad</Text>
            <QuantityControl
              accessibilityLabel="Cantidad en el inventario"
              onChange={setQuantity}
              value={quantity}
            />
          </View>
          <View style={styles.field}>
            <Text style={styles.label}>Mínimo</Text>
            <QuantityControl
              accessibilityLabel="Cantidad mínima"
              onChange={setMinimum}
              value={minimum}
            />
          </View>
          <TextField
            accessibilityLabel="Nota de uso"
            label="Nota de uso"
            multiline
            onChangeText={setInstructions}
            placeholder="Por ejemplo, cómo medir el disco"
            value={instructions}
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <PrimaryButton
            disabled={saving || (Boolean(itemId) && !item)}
            label={saving ? 'Guardando…' : 'Guardar'}
            onPress={() => {
              void onSave();
            }}
          />
          {item ? (
            <DangerButton
              accessibilityLabel={`Eliminar ${item.name}`}
              disabled={saving}
              label="Eliminar"
              onPress={() => {
                void onDelete();
              }}
            />
          ) : null}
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
  content: {
    gap: 16,
    padding: 16,
    paddingBottom: 32,
  },
  field: {
    gap: 8,
  },
  label: {
    color: theme.text,
    fontSize: 17,
    fontWeight: '700',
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
