/**
 * Service layer configuration (v2.1 — Cross-Platform Desktop + Mobile).
 * Sesuai docs/DATA_CONTRACT.md.
 *
 * Ubah DATA_DRIVER (atau env VITE_DATA_DRIVER) untuk beralih backend tanpa
 * mengubah kode komponen React:
 * - 'MOCK'  : localStorage lokal (default selama pengembangan frontend)
 * - 'HTTP'  : backend REST terpusat (sync bersamaan Desktop + Mobile)
 * - 'TAURI' : perintah lokal Rust via Tauri invoke()
 */

const env =
  typeof import.meta !== "undefined" && import.meta.env ? import.meta.env : {};

export const APP_CONFIG = {
  DATA_DRIVER: String(env.VITE_DATA_DRIVER || "MOCK").toUpperCase(),
  API_BASE_URL: String(
    env.VITE_API_BASE_URL || "http://localhost:8080/api/v1"
  ).replace(/\/+$/, ""),
  TIMEZONE: "Asia/Jakarta", // WIB
};

export const DATA_DRIVER = APP_CONFIG.DATA_DRIVER;

export const STORAGE_KEY = "apotek_v2_1_store";
export const OPERATOR_STORAGE_KEY = "apotek_v2_operator";
export const PHARMACY_PROFILE_KEY = "apotek_v2_pharmacy_profile";

export const DEFAULT_PHARMACY_PROFILE = {
  pharmacy_name: "Apotek Sehat Sentosa",
  address: "Jl. Diponegoro No. 48, Bandung 40115",
  phone: "(022) 555-0194",
  sia_no: "SIA 442/0182/DINKES/2026",
  pharmacist_name: "Apt. Rina Kusuma, S.Farm.",
  sipa_no: "SIPA 19910514/2026/0419",
};

export const ERROR_CODES = {
  VALIDATION_ERROR: "VALIDATION_ERROR",
  LIMIT_EXCEEDED: "LIMIT_EXCEEDED",
  INSUFFICIENT_STOCK: "INSUFFICIENT_STOCK",
  DUPLICATE_NIK: "DUPLICATE_NIK",
  PRESCRIPTION_LOCKED: "PRESCRIPTION_LOCKED",
  ALREADY_VOIDED: "ALREADY_VOIDED",
  VERSION_CONFLICT: "VERSION_CONFLICT",
  NOT_FOUND: "NOT_FOUND",
  NETWORK_ERROR: "NETWORK_ERROR",
  UNKNOWN_ERROR: "UNKNOWN_ERROR",
};

/**
 * Standard response wrappers matching docs/DATA_CONTRACT.md.
 */
export function ok(data) {
  return { ok: true, data };
}

/**
 * Structured error wrapper.
 * Supports fail(code, message) or fail(errorOrMessage).
 */
export function fail(codeOrError, message) {
  if (typeof codeOrError === "string" && typeof message === "string") {
    return {
      ok: false,
      code: codeOrError,
      error: message,
    };
  }

  if (typeof codeOrError === "string") {
    return {
      ok: false,
      code: ERROR_CODES.UNKNOWN_ERROR,
      error: codeOrError,
    };
  }

  return {
    ok: false,
    code: codeOrError?.code || ERROR_CODES.UNKNOWN_ERROR,
    error: codeOrError?.error || codeOrError?.message || "Terjadi kesalahan.",
  };
}

/**
 * Tiny async delay helper to mimic IPC/network latency when needed.
 */
export function simulateDelay(ms = 0) {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}
