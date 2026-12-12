import { Alert } from 'react-native';

export function askLinkedDelete(): Promise<'cancel' | 'keep-stock' | 'delete-stock'> {
  return new Promise((resolve) => {
    Alert.alert(
      'Eliminar',
      '¿También eliminás la fila del inventario? Si no, se borra el medicamento y el elemento queda en el inventario.',
      [
        { text: 'Cancelar', style: 'cancel', onPress: () => resolve('cancel') },
        { text: 'No, dejar el inventario', onPress: () => resolve('keep-stock') },
        {
          text: 'Sí, eliminar inventario',
          style: 'destructive',
          onPress: () => resolve('delete-stock'),
        },
      ],
      { cancelable: true, onDismiss: () => resolve('cancel') },
    );
  });
}

export function askConfirm(title: string, message: string, confirmLabel: string): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(
      title,
      message,
      [
        { text: 'Cancelar', style: 'cancel', onPress: () => resolve(false) },
        { text: confirmLabel, style: 'destructive', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}
