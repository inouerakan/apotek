import { STORAGE_KEY } from "./config";
import { createInitialStore } from "../mocks/seedData";
import { getWibTodayISO } from "../utils/platform";

let memoryStore = null;

function canUseLocalStorage() {
  try {
    return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
  } catch {
    return false;
  }
}

export function clone(val) {
  if (typeof structuredClone === "function") {
    return structuredClone(val);
  }
  return JSON.parse(JSON.stringify(val));
}

function isValidV2Store(parsed) {
  return (
    parsed &&
    typeof parsed === "object" &&
    Array.isArray(parsed.prescriptions) &&
    Array.isArray(parsed.dispensing_logs)
  );
}

export function getStore() {
  if (memoryStore) return memoryStore;

  if (canUseLocalStorage()) {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (isValidV2Store(parsed)) {
          memoryStore = parsed;
          return memoryStore;
        }
      }
    } catch {
      // Fallback to fresh v2 seed data if localStorage is corrupted
    }
  }

  memoryStore = createInitialStore();
  saveStore(memoryStore);
  return memoryStore;
}

export function saveStore(nextStore) {
  memoryStore = nextStore;
  if (canUseLocalStorage()) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(memoryStore));
    } catch {
      // Ignore quota errors in restricted webviews
    }
  }
  return memoryStore;
}

export function resetStore() {
  const fresh = createInitialStore();
  saveStore(fresh);
  return clone(fresh);
}

export function generateId(prefix) {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

/**
 * Evaluates automatic expiry for ACTIVE prescriptions whose expires_at < today (WIB).
 * Mutates the supplied store in-place and returns true if any prescription changed.
 */
export function applyExpiryEvaluation(store, todayISO = getWibTodayISO()) {
  let changed = false;
  for (const rx of store.prescriptions || []) {
    if (rx.status === "ACTIVE" && rx.expires_at && rx.expires_at < todayISO) {
      rx.status = "EXPIRED";
      changed = true;
    }
  }
  return changed;
}

export function isExpiredDate(expiresAt, todayISO = getWibTodayISO()) {
  return Boolean(expiresAt && /^\d{4}-\d{2}-\d{2}$/.test(expiresAt) && expiresAt < todayISO);
}
