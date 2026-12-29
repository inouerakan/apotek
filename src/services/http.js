import { APP_CONFIG, ERROR_CODES, fail, ok } from "./config";

/**
 * Transport HTTP tanpa urusan sesi. Selalu menjawab { ok, ... } dan tidak pernah melempar.
 * Isi request dan respons tidak pernah ditulis ke console karena memuat data pasien.
 */
const DEFAULT_TIMEOUT_MS = 15_000;

export function buildApiUrl(path, query = {}, baseUrl = APP_CONFIG.API_BASE_URL) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== "") params.append(key, String(value));
  }
  const text = params.toString();
  return `${baseUrl}${path}${text ? `?${text}` : ""}`;
}

/** Dipakai bila jawaban tidak memuat kode dari server, misalnya halaman galat dari proxy. */
function fallbackError(status) {
  if (status === 401) return ["UNAUTHENTICATED", "Sesi berakhir. Silakan masuk kembali."];
  if (status === 403) return ["FORBIDDEN", "Anda tidak memiliki izin untuk tindakan ini."];
  if (status === 404) return ["NOT_FOUND", "Data yang diminta tidak ditemukan."];
  if (status === 409) return ["CONFLICT", "Data berubah dari perangkat lain. Muat ulang lalu coba lagi."];
  if (status === 429) return ["RATE_LIMITED", "Terlalu banyak permintaan. Tunggu sebentar lalu coba lagi."];
  if (status >= 502 && status <= 504) return [ERROR_CODES.NETWORK_ERROR, "Server sedang tidak tersedia."];
  if (status >= 500) return ["INTERNAL_ERROR", "Terjadi kesalahan di server. Hubungi admin."];
  return ["VALIDATION_ERROR", "Data yang dikirim tidak valid."];
}

function toFailure(status, payload, retryAfter) {
  const [code, message] = fallbackError(status);
  // 502 sampai 504: server atau databasenya mati, jadi diperlakukan seperti jaringan putus.
  const known = !(status >= 502 && status <= 504) && payload && typeof payload === "object" && payload.code;
  const requestId = known ? payload.meta?.requestId : undefined;
  const text = known ? payload.error : message;
  return fail(known ? payload.code : code, status >= 500 && requestId ? `${text} Kode: ${requestId.slice(0, 8)}` : text, {
    status,
    details: known ? (payload.details ?? {}) : {},
    ...(retryAfter ? { retryAfter: Number(retryAfter) } : {}),
  });
}

export function fileNameFrom(disposition, fallback) {
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition ?? "")?.[1];
  if (encoded) return decodeURIComponent(encoded);
  return /filename="?([^";]+)"?/i.exec(disposition ?? "")?.[1] ?? fallback;
}

async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

export async function send({
  method = "GET",
  path,
  query,
  body,
  headers = {},
  timeoutMs = DEFAULT_TIMEOUT_MS,
  signal,
  credentials,
  as = "json",
}) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, timeoutMs);
  signal?.addEventListener("abort", abort, { once: true });
  try {
    const response = await fetch(buildApiUrl(path, query), {
      method,
      headers: {
        Accept: "application/json",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...headers,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      ...(credentials ? { credentials } : {}),
      cache: "no-store",
      signal: controller.signal,
    });
    if (!response.ok) {
      return toFailure(response.status, await readJson(response), response.headers.get("Retry-After"));
    }
    if (as === "blob") {
      const fileName = fileNameFrom(response.headers.get("Content-Disposition"), "unduhan");
      return ok({ blob: await response.blob(), fileName });
    }
    const payload = await readJson(response);
    if (payload?.ok !== true) return fail(ERROR_CODES.UNKNOWN_ERROR, "Jawaban server tidak dikenali.");
    return ok(payload.data, { meta: payload.meta });
  } catch {
    if (signal?.aborted) return fail(ERROR_CODES.ABORTED, "Dibatalkan.");
    return fail(ERROR_CODES.NETWORK_ERROR, "Server tidak terjangkau. Periksa koneksi internet.");
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }
}
