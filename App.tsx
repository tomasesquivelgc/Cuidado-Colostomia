import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { theme } from './src/theme';
import './src/notifications/reminders';
import BagChangeScreen from './src/screens/BagChangeScreen';
import HomeScreen from './src/screens/HomeScreen';
import InventoryFormScreen from './src/screens/InventoryFormScreen';
import MedicineFormScreen from './src/screens/MedicineFormScreen';

type Route =
  | { name: 'home'; notice?: string }
  | { name: 'inventory-form'; itemId?: string }
  | { name: 'medicine-form'; medicineId?: string }
  | { name: 'bag-change' };

export default function App() {
  const [route, setRoute] = useState<Route>({ name: 'home' });

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.screen}>
        <StatusBar style="light" />
        {route.name === 'home' ? (
          <HomeScreen
            notice={route.notice}
            onAddInventory={() => setRoute({ name: 'inventory-form' })}
            onAddMedicine={() => setRoute({ name: 'medicine-form' })}
            onDismissNotice={() => setRoute({ name: 'home' })}
            onEditInventory={(itemId) => setRoute({ name: 'inventory-form', itemId })}
            onEditMedicine={(medicineId) => setRoute({ name: 'medicine-form', medicineId })}
            onStartChange={() => setRoute({ name: 'bag-change' })}
          />
        ) : null}
        {route.name === 'inventory-form' ? (
          <InventoryFormScreen
            itemId={route.itemId}
            onCancel={() => setRoute({ name: 'home' })}
            onSaved={(notice) => setRoute(notice ? { name: 'home', notice } : { name: 'home' })}
          />
        ) : null}
        {route.name === 'medicine-form' ? (
          <MedicineFormScreen
            medicineId={route.medicineId}
            onCancel={() => setRoute({ name: 'home' })}
            onSaved={(notice) => setRoute({ name: 'home', notice })}
          />
        ) : null}
        {route.name === 'bag-change' ? (
          <BagChangeScreen
            onCancel={() => setRoute({ name: 'home' })}
            onDone={(notice) => setRoute({ name: 'home', notice })}
          />
        ) : null}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  screen: {
    backgroundColor: theme.background,
    flex: 1,
  },
});
