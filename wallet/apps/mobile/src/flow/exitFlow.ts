import { router } from 'expo-router';
import { clearFlow } from './useFlowStore';

/** Leave the passport flow (finished or abandoned): drop its in-memory data and return home. */
export function exitFlow(): void {
  clearFlow();
  router.dismissTo('/');
}
