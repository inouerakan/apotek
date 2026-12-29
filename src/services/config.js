/**
 * Konfigurasi lapisan data. Kontraknya ada di docs/DATA_CONTRACT.md.
 *
 * - HTTP: backend terpusat. Satu-satunya driver yang boleh dipakai build production.
 * - MOCK: demo tampilan tanpa server, hanya untuk `npm run dev`.
 */
const env = import.meta.env ?? {};

export const apiUrlAt = (host) => `http://${host}:8080/api/v1`;

/** Saat dev dan UAT di browser, API dicari di host yang sama dengan halaman supaya cookie sesi tetap same-site. */
const sameHostApiUrl = () => apiUrlAt(globalThis.location?.hostname || "localhost");

/**
 * Build untuk UAT di Wi-Fi sendiri (`--mode uat`, lihat docs/UAT-ANDROID.md). Servernya laptop, dan aplikasi ponsel
 * menanyakan alamatnya karena router bisa menggantinya. Build production selalu memakai alamat HTTPS dari build.
 */
export const UAT_SERVER_KEY = "apotek_uat_server";
export const UAT_SERVER = env.MODE === "uat" ? localStorage.getItem(UAT_SERVER_KEY) : null;

export const APP_CONFIG = {
  DATA_DRIVER: String(env.VITE_DATA_DRIVER || "HTTP").toUpperCase(),
  API_BASE_URL: UAT_SERVER ? apiUrlAt(UAT_SERVER) : String(env.VITE_API_BASE_URL || sameHostApiUrl()).replace(/\/+$/, ""),
  TIMEZONE: "Asia/Jakarta",
};

export const IS_MOCK = Boolean(env.DEV) && APP_CONFIG.DATA_DRIVER === "MOCK";

// Build production sudah ditolak di vite.config.js; pemeriksaan ini lapisan kedua.
if (env.PROD && APP_CONFIG.DATA_DRIVER !== "HTTP") {
  throw new Error("Build production hanya boleh memakai VITE_DATA_DRIVER=HTTP.");
}

/** Kode yang dibuat client. Kode lain berasal dari server. */
export const ERROR_CODES = {
  NETWORK_ERROR: "NETWORK_ERROR",
  ABORTED: "ABORTED",
  UNKNOWN_ERROR: "UNKNOWN_ERROR",
};

export const ok = (data, extra = {}) => ({ ok: true, data, ...extra });
export const fail = (code, error, extra = {}) => ({ ok: false, code, error, ...extra });
