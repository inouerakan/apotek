import { ERROR_CODES, IS_MOCK, fail } from "./config";
import { connection } from "./connection";
import { buildApiUrl, send } from "./http";
import { refreshSession, session } from "./session";

/**
 * Satu-satunya pintu ke data. Komponen memanggil service, service memanggil fungsi di sini.
 *
 * - 401: sesi ditukar sekali, lalu permintaan diulang.
 * - Server mati: bacaan memakai data terakhir di memori, tulisan ditolak sebelum dikirim.
 * - Transaksi memakai Idempotency-Key, sehingga aman dikirim ulang.
 */
const CACHE_LIMIT = 200;
const RETRY_DELAY_MS = 1_000;

/** Hanya di memori: data pasien tidak ditulis ke disk perangkat. */
const cache = new Map();
let cacheOwner = null;

session.subscribe(() => {
  const owner = session.get().user?.id ?? null;
  if (owner !== cacheOwner) cache.clear();
  cacheOwner = owner;
});

function remember(key, { data, meta }) {
  cache.delete(key);
  cache.set(key, { data, meta });
  if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value);
}

/** Jawaban saat server tidak terjangkau. */
function offlineAnswer(cacheKey) {
  if (!cacheKey) return fail(ERROR_CODES.NETWORK_ERROR, "Server tidak terjangkau. Perubahan belum disimpan.");
  const saved = cache.get(cacheKey);
  return saved
    ? { ok: true, ...saved, stale: true }
    : fail(ERROR_CODES.NETWORK_ERROR, "Server tidak terjangkau dan data ini belum pernah dimuat.");
}

let profileCheckedAt = 0;

/** Izin bisa berubah di tengah sesi; layar menyesuaikan diri tanpa harus masuk ulang. */
async function reactToForbidden(result) {
  if (result.code === "PASSWORD_CHANGE_REQUIRED") {
    session.setUser({ ...session.get().user, must_change_password: true });
  } else if (result.code === "FORBIDDEN" && Date.now() - profileCheckedAt > 10_000) {
    profileCheckedAt = Date.now();
    const profile = await sendAuthorized({ path: "/auth/me" });
    if (profile.ok) session.setUser(profile.data);
  }
}

async function sendAuthorized(request) {
  const attempt = () =>
    send({ ...request, headers: { ...request.headers, Authorization: `Bearer ${session.token()}` } });

  const used = session.token();
  if (!used) return fail("UNAUTHENTICATED", "Silakan masuk.");
  const result = await attempt();
  if (result.status !== 401) return result;

  if (session.token() === used) {
    const renewed = await refreshSession();
    if (!renewed.ok) return renewed.code === ERROR_CODES.NETWORK_ERROR ? renewed : result;
  }
  return session.token() ? attempt() : result;
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const lostConnection = (result) => result.code === ERROR_CODES.NETWORK_ERROR;
/** Jawaban terpotong di tengah jalan: server mungkin sudah selesai memproses. */
const isUnreadable = (result) => result.code === ERROR_CODES.UNKNOWN_ERROR;

export async function apiRequest({ method = "GET", path, query, body, idempotencyKey, timeoutMs, signal, as = "json" }) {
  if (import.meta.env.DEV && IS_MOCK) {
    const { mockRequest } = await import("../mocks/server");
    return mockRequest({ method, path, query, body });
  }

  const isRead = method === "GET";
  const cacheKey = isRead && as === "json" ? buildApiUrl(path, query) : null;
  if (!connection.get().online) return offlineAnswer(cacheKey);

  const request = {
    method,
    path,
    query,
    body: isRead ? undefined : (body ?? {}),
    headers: idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {},
    timeoutMs,
    signal,
    as,
  };
  let result = await sendAuthorized(request);
  if ((lostConnection(result) || isUnreadable(result)) && idempotencyKey) {
    await wait(RETRY_DELAY_MS);
    result = await sendAuthorized(request);
  }

  if (result.code === ERROR_CODES.ABORTED) return result;
  if (lostConnection(result) || (!isRead && isUnreadable(result))) {
    if (lostConnection(result)) connection.reportFailure();
    if (isRead) return offlineAnswer(cacheKey ?? path);
    return {
      ...result,
      /** Permintaan mungkin sudah diproses; hanya jawabannya yang tidak sampai. */
      uncertain: true,
      error: idempotencyKey
        ? "Jawaban server tidak diterima. Tekan “Coba lagi”; transaksi tidak akan tercatat dua kali."
        : "Jawaban server tidak diterima. Periksa dulu apakah data sudah tersimpan sebelum mencoba lagi.",
    };
  }

  connection.reportSuccess();
  if (result.ok && cacheKey) remember(cacheKey, result);
  if (result.status === 403) await reactToForbidden(result);
  return result;
}

export const get = (path, query, options) => apiRequest({ path, query, ...options });
export const post = (path, body, options) => apiRequest({ method: "POST", path, body, ...options });
export const patch = (path, body, options) => apiRequest({ method: "PATCH", path, body, ...options });
export const put = (path, body, options) => apiRequest({ method: "PUT", path, body, ...options });
export const del = (path, options) => apiRequest({ method: "DELETE", path, ...options });
export const download = (path) => apiRequest({ path, as: "blob", timeoutMs: 120_000 });

/** `randomUUID` hanya ada di konteks aman; ini juga berjalan saat dev lewat alamat LAN. */
export const newIdempotencyKey = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
