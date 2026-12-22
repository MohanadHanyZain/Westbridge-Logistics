/**
 * Module switches.
 *
 * Set a flag to `true` to bring a module back.
 */
export const FEATURES = {
  /** Storage module: products, receipts, transfers, pickups, discharge. */
  storage: true,
} as const;

export const isStorageModuleEnabled: boolean = FEATURES.storage;
