/**
 * Module switches.
 *
 * Set a flag to `true` to bring a module back. The storage module is turned
 * off for now: its routes, sidebar links and forms are hidden, but the code,
 * the database tables and the services stay in place.
 */
export const FEATURES = {
  /** Storage module: products, receipts, transfers, pickups, discharge. */
  storage: false,
} as const;

export const isStorageModuleEnabled: boolean = FEATURES.storage;
