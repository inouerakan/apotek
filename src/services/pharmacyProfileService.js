import {
  DEFAULT_PHARMACY_PROFILE,
  ERROR_CODES,
  PHARMACY_PROFILE_KEY,
  fail,
  ok,
  simulateDelay,
} from "./config";
import { apiRequest } from "./apiClient";
import { clone } from "./store";

/**
 * Pharmacy profile service (v2.1 — Kop Surat / Kopi Resep).
 * REST:
 * - GET   /settings/pharmacy-profile
 * - PATCH /settings/pharmacy-profile
 *
 * Tauri commands:
 * - get_pharmacy_profile, update_pharmacy_profile
 */

let memoryProfile = null;

function canUseLocalStorage() {
  try {
    return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
  } catch {
    return false;
  }
}

function readStoredProfile() {
  if (memoryProfile) return memoryProfile;

  if (canUseLocalStorage()) {
    try {
      const raw = window.localStorage.getItem(PHARMACY_PROFILE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          memoryProfile = { ...DEFAULT_PHARMACY_PROFILE, ...parsed };
          return memoryProfile;
        }
      }
    } catch {
      // Fallback to defaults if storage is corrupted
    }
  }

  memoryProfile = { ...DEFAULT_PHARMACY_PROFILE };
  return memoryProfile;
}

function writeStoredProfile(nextProfile) {
  memoryProfile = { ...DEFAULT_PHARMACY_PROFILE, ...nextProfile };
  if (canUseLocalStorage()) {
    try {
      window.localStorage.setItem(
        PHARMACY_PROFILE_KEY,
        JSON.stringify(memoryProfile)
      );
    } catch {
      // Ignore quota errors in restricted webviews
    }
  }
  return memoryProfile;
}

export async function getPharmacyProfile() {
  return apiRequest({
    method: "GET",
    path: "/settings/pharmacy-profile",
    tauriCommand: "get_pharmacy_profile",
    mockHandler: async () => {
      await simulateDelay();
      return ok(clone(readStoredProfile()));
    },
  });
}

export async function updatePharmacyProfile(payload = {}) {
  return apiRequest({
    method: "PATCH",
    path: "/settings/pharmacy-profile",
    body: payload,
    tauriCommand: "update_pharmacy_profile",
    tauriArgs: { payload },
    mockHandler: async () => {
      await simulateDelay();
      const current = readStoredProfile();
      const nextName =
        payload?.pharmacy_name !== undefined
          ? String(payload.pharmacy_name || "").trim()
          : current.pharmacy_name;

      if (!nextName) {
        return fail(ERROR_CODES.VALIDATION_ERROR, "Nama apotek wajib diisi.");
      }

      const next = {
        pharmacy_name: nextName,
        address:
          payload?.address !== undefined
            ? String(payload.address || "").trim()
            : current.address,
        phone:
          payload?.phone !== undefined
            ? String(payload.phone || "").trim()
            : current.phone,
        sia_no:
          payload?.sia_no !== undefined
            ? String(payload.sia_no || "").trim()
            : current.sia_no,
        pharmacist_name:
          payload?.pharmacist_name !== undefined
            ? String(payload.pharmacist_name || "").trim()
            : current.pharmacist_name,
        sipa_no:
          payload?.sipa_no !== undefined
            ? String(payload.sipa_no || "").trim()
            : current.sipa_no,
      };

      const saved = writeStoredProfile(next);
      return ok(clone(saved));
    },
  });
}

export function resetPharmacyProfile() {
  return clone(writeStoredProfile({ ...DEFAULT_PHARMACY_PROFILE }));
}
