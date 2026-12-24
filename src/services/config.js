/**
 * Service layer configuration.
 * Flip USE_MOCK to false when Rust/Tauri backend commands are ready.
 */
export const USE_MOCK = true;

export const STORAGE_KEY = "apotek_desktop_store_v1";

/**
 * Standard response wrappers matching docs/DATA_CONTRACT.md.
 */
export function ok(data) {
  return { ok: true, data };
}

export function fail(error) {
  return { ok: false, error: typeof error === "string" ? error : error?.message || "Terjadi kesalahan" };
}

/**
 * Tiny async delay helper to mimic IPC latency lightly without feeling sluggish.
 */
export function simulateDelay(ms = 0) {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}
