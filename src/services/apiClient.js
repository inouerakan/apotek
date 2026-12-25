import { APP_CONFIG, ERROR_CODES, ok, fail } from "./config";

/**
 * Transport-agnostic API client (MOCK | HTTP | TAURI).
 * Komponen React dilarang memanggil fetch() atau invoke() langsung — seluruh
 * operasi data melewati service yang memakai adapter ini.
 */

const DEFAULT_TIMEOUT_MS = 15_000;

export function buildApiUrl(path, query = {}, baseUrl = APP_CONFIG.API_BASE_URL) {
  const cleanBase = String(baseUrl || "").replace(/\/+$/, "");
  const cleanPath = String(path || "").startsWith("/")
    ? String(path)
    : `/${String(path || "")}`;

  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query || {})) {
    if (value === undefined || value === null || value === "") continue;
    params.append(key, String(value));
  }

  const qs = params.toString();
  return qs ? `${cleanBase}${cleanPath}?${qs}` : `${cleanBase}${cleanPath}`;
}

function mapHttpStatusToError(status, serverMessage) {
  if (status === 409) {
    return {
      code: ERROR_CODES.VERSION_CONFLICT,
      error:
        serverMessage ||
        "Data resep baru saja diperbarui dari perangkat lain. Memuat ulang data terbaru...",
    };
  }
  if (status === 404) {
    return {
      code: ERROR_CODES.NOT_FOUND,
      error: serverMessage || "Data yang diminta tidak ditemukan.",
    };
  }
  if (status === 400 || status === 422) {
    return {
      code: ERROR_CODES.VALIDATION_ERROR,
      error: serverMessage || "Input yang dikirim tidak valid.",
    };
  }
  if (status >= 500) {
    return {
      code: ERROR_CODES.NETWORK_ERROR,
      error: serverMessage || "Server backend sedang mengalami gangguan.",
    };
  }
  return {
    code: ERROR_CODES.UNKNOWN_ERROR,
    error: serverMessage || `Permintaan gagal (HTTP ${status}).`,
  };
}

function normalizeServerError(payload, status) {
  const serverMessage =
    typeof payload === "string"
      ? payload
      : payload?.error || payload?.message || "";
  const mapped = mapHttpStatusToError(status, serverMessage);

  return fail(payload?.code || mapped.code, mapped.error);
}

async function parseResponseBody(response) {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export async function httpRequest({
  method = "GET",
  path,
  query,
  body,
  headers = {},
  timeoutMs = DEFAULT_TIMEOUT_MS,
  fetchImpl,
  baseUrl,
}) {
  const doFetch = fetchImpl || (typeof fetch === "function" ? fetch : null);
  if (!doFetch) {
    return fail(
      ERROR_CODES.NETWORK_ERROR,
      "Lingkungan ini tidak mendukung koneksi HTTP."
    );
  }

  const url = buildApiUrl(path, query, baseUrl);
  const controller =
    typeof AbortController !== "undefined" ? new AbortController() : null;
  const timeoutId = controller
    ? setTimeout(() => controller.abort(), timeoutMs)
    : null;

  try {
    const requestHeaders = {
      Accept: "application/json",
      ...headers,
    };
    const init = {
      method: method.toUpperCase(),
      headers: requestHeaders,
      signal: controller?.signal,
    };

    if (body !== undefined) {
      requestHeaders["Content-Type"] = "application/json";
      init.body = JSON.stringify(body);
    }

    const response = await doFetch(url, init);
    const payload = await parseResponseBody(response);

    if (!response.ok) {
      return normalizeServerError(payload, response.status);
    }

    if (payload && typeof payload === "object" && typeof payload.ok === "boolean") {
      return payload.ok
        ? ok(payload.data)
        : fail(payload.code || ERROR_CODES.UNKNOWN_ERROR, payload.error || "Permintaan gagal.");
    }

    return ok(payload);
  } catch (err) {
    if (err?.name === "AbortError") {
      return fail(
        ERROR_CODES.NETWORK_ERROR,
        "Koneksi ke server backend kehabisan waktu. Silakan coba lagi."
      );
    }
    return fail(
      ERROR_CODES.NETWORK_ERROR,
      "Tidak dapat terhubung ke server backend. Periksa koneksi jaringan lalu coba lagi."
    );
  } finally {
    if (timeoutId !== null) clearTimeout(timeoutId);
  }
}

function parseTauriError(err) {
  if (err && typeof err === "object" && err.code && err.error) {
    return fail(err.code, err.error);
  }

  const raw = typeof err === "string" ? err : err?.message || "";
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && (parsed.code || parsed.error)) {
      return fail(
        parsed.code || ERROR_CODES.UNKNOWN_ERROR,
        parsed.error || parsed.message || "Terjadi kesalahan pada backend Tauri."
      );
    }
  } catch {
    // Plain text error from Rust command
  }

  const upper = raw.toUpperCase();
  if (upper.includes("VERSION_CONFLICT")) {
    return fail(
      ERROR_CODES.VERSION_CONFLICT,
      "Data resep baru saja diperbarui dari perangkat lain. Memuat ulang data terbaru..."
    );
  }
  if (upper.includes("LIMIT_EXCEEDED")) {
    return fail(ERROR_CODES.LIMIT_EXCEEDED, raw || "Jumlah melebihi sisa limit obat.");
  }
  if (upper.includes("PRESCRIPTION_LOCKED")) {
    return fail(ERROR_CODES.PRESCRIPTION_LOCKED, raw || "Resep sedang terkunci.");
  }
  if (upper.includes("ALREADY_VOIDED")) {
    return fail(ERROR_CODES.ALREADY_VOIDED, raw || "Transaksi sudah pernah di-void.");
  }
  if (upper.includes("NOT_FOUND")) {
    return fail(ERROR_CODES.NOT_FOUND, raw || "Data tidak ditemukan.");
  }

  return fail(
    ERROR_CODES.UNKNOWN_ERROR,
    raw || "Gagal menjalankan perintah backend Tauri."
  );
}

export async function tauriRequest({ command, args = {} }) {
  if (!command) {
    return fail(ERROR_CODES.VALIDATION_ERROR, "Nama perintah Tauri tidak valid.");
  }

  try {
    const { invoke } = await import("@tauri-apps/api/core");
    const result = await invoke(command, args);
    if (result && typeof result === "object" && typeof result.ok === "boolean") {
      return result.ok
        ? ok(result.data)
        : fail(result.code || ERROR_CODES.UNKNOWN_ERROR, result.error || "Perintah gagal.");
    }
    return ok(result);
  } catch (err) {
    return parseTauriError(err);
  }
}

/**
 * Single entry point used by all v2 services.
 */
export async function apiRequest({
  driver,
  method = "GET",
  path,
  query,
  body,
  headers,
  timeoutMs,
  tauriCommand,
  tauriArgs,
  mockHandler,
}) {
  const activeDriver = String(driver || APP_CONFIG.DATA_DRIVER || "MOCK").toUpperCase();

  if (activeDriver === "MOCK") {
    if (typeof mockHandler !== "function") {
      return fail(ERROR_CODES.UNKNOWN_ERROR, "Handler mode MOCK belum tersedia.");
    }
    try {
      return await mockHandler();
    } catch (err) {
      return fail(
        ERROR_CODES.UNKNOWN_ERROR,
        err?.message || "Terjadi kesalahan pada penyimpanan lokal."
      );
    }
  }

  if (activeDriver === "HTTP") {
    return httpRequest({ method, path, query, body, headers, timeoutMs });
  }

  if (activeDriver === "TAURI") {
    return tauriRequest({ command: tauriCommand, args: tauriArgs });
  }

  return fail(
    ERROR_CODES.VALIDATION_ERROR,
    `DATA_DRIVER '${activeDriver}' tidak dikenali. Gunakan MOCK, HTTP, atau TAURI.`
  );
}
