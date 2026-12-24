import { STORAGE_KEY } from "./config";
import { createInitialStore } from "../mocks/seedData";

let memoryStore = null;

function canUseLocalStorage() {
  try {
    return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
  } catch {
    return false;
  }
}

export function getStore() {
  if (memoryStore) return memoryStore;

  if (canUseLocalStorage()) {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (
          parsed &&
          Array.isArray(parsed.medicines) &&
          Array.isArray(parsed.patients) &&
          Array.isArray(parsed.prescriptions) &&
          Array.isArray(parsed.redemptions)
        ) {
          memoryStore = parsed;
          return memoryStore;
        }
      }
    } catch {
      // Fallback to fresh seed data if storage is corrupted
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
  return fresh;
}

export function generateId(prefix) {
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

export function clone(val) {
  return structuredClone(val);
}
