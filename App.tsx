import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { theme } from './src/theme';
import './src/notifications/reminders';
import BagChangeScreen from './src/screens/BagChangeScreen';
import DietPlanScreen from './src/screens/DietPlanScreen';
import DietScreen from './src/screens/DietScreen';
import HomeScreen from './src/screens/HomeScreen';
import InventoryFormScreen from './src/screens/InventoryFormScreen';
import MedicineFormScreen from './src/screens/MedicineFormScreen';
import WatchedFoodsScreen from './src/screens/WatchedFoodsScreen';

type Route =
  | { name: 'home'; notice?: string }
  | { name: 'inventory-form'; itemId?: string }
  | { name: 'medicine-form'; medicineId?: string }
  | { name: 'bag-change' }
  | { name: 'diet' }
  | { name: 'diet-plan' }
  | { name: 'watched-foods' };

export default function App() {
  const [route, setRoute] = useState<Route>({ name: 'home' });

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.screen}>
        <StatusBar style="dark" />
        {route.name === 'home' ? (
          <HomeScreen
            notice={route.notice}
            onAddInventory={() => setRoute({ name: 'inventory-form' })}
            onAddMedicine={() => setRoute({ name: 'medicine-form' })}
            onDismissNotice={() => setRoute({ name: 'home' })}
            onEditInventory={(itemId) => setRoute({ name: 'inventory-form', itemId })}
            onEditMedicine={(medicineId) => setRoute({ name: 'medicine-form', medicineId })}
            onOpenDiet={() => setRoute({ name: 'diet' })}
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
        {route.name === 'diet' ? (
          <DietScreen
            onCancel={() => setRoute({ name: 'home' })}
            onEditPlan={() => setRoute({ name: 'diet-plan' })}
            onOpenFoods={() => setRoute({ name: 'watched-foods' })}
          />
        ) : null}
        {route.name === 'diet-plan' ? (
          <DietPlanScreen onCancel={() => setRoute({ name: 'diet' })} onSaved={() => setRoute({ name: 'diet' })} />
        ) : null}
        {route.name === 'watched-foods' ? (
          <WatchedFoodsScreen onCancel={() => setRoute({ name: 'diet' })} />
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
