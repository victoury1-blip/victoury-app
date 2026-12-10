
import { isStaleBundleError as estPerime } from '../lib/bundleRecovery';
import { it as it2, expect as expect2 } from 'vitest';
it2('import de page neutralisé = bundle périmé', () => {
  expect2(estPerime("Cannot read properties of undefined (reading 'default')")).toBe(true);
  expect2(estPerime('x is not a function')).toBe(false);
});
