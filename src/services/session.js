import { ERROR_CODES, fail } from "./config";
import { connection } from "./connection";
import { send } from "./http";
import { isNative, vault } from "./vault";

/**
 * Sesi pengguna. Access token hanya ada di memori; refresh token berupa cookie HttpOnly (web) atau
 * isi brankas OS (native). Keduanya tidak pernah masuk localStorage.
 *
 * status: starting | unreachable (server mati saat aplikasi dibuka) | signed-out | signed-in
 */
let state = { status: "starting", user: null, notice: "" };
let accessToken = null;
let refreshing = null;
const listeners = new Set();

const LOGOUT_PENDING = "apotek_logout_pending";
const CLIENT = { "X-Client-Type": isNative ? "native" : "web" };

function set(next) {
  state = { ...state, ...next };
  for (const listener of [...listeners]) listener();
}

const authCall = (path, body = {}) =>
  send({ method: "POST", path, body, headers: CLIENT, credentials: "include" });

function track(result) {
  if (result.code === ERROR_CODES.NETWORK_ERROR) connection.reportFailure();
  else connection.reportSuccess();
  return result;
}

async function adopt({ access_token, refresh_token, user }) {
  accessToken = access_token;
  if (refresh_token) await vault.write(refresh_token);
  set({ status: "signed-in", user, notice: "" });
}

function end(notice) {
  accessToken = null;
  set({ status: "signed-out", user: null, notice });
}

/**
 * Keluar saat server mati tidak bisa menghapus cookie HttpOnly. Penanda ini membuat aplikasi menyelesaikan
 * logout dulu saat dibuka lagi, bukan masuk otomatis sebagai pengguna sebelumnya.
 */
const pendingLogout = {
  mark: () => !isNative && localStorage.setItem(LOGOUT_PENDING, "1"),
  clear: () => localStorage.removeItem(LOGOUT_PENDING),
  exists: () => !isNative && localStorage.getItem(LOGOUT_PENDING) === "1",
};

async function exchange() {
  const refreshToken = isNative ? await vault.read() : undefined;
  if (isNative && !refreshToken) {
    end("");
    return fail("UNAUTHENTICATED", "Silakan masuk.");
  }
  const result = track(await authCall("/auth/refresh", refreshToken ? { refreshToken } : {}));
  if (result.ok) await adopt(result.data);
  else if (result.code === "UNAUTHENTICATED") {
    if (isNative) await vault.clear();
    end(state.status === "signed-in" ? "Sesi berakhir. Silakan masuk kembali." : "");
  }
  return result;
}

/** Semua permintaan yang gagal 401 bersamaan menunggu satu penukaran token; antar-tab dijaga Web Locks. */
export function refreshSession() {
  refreshing ??= Promise.resolve(
    navigator.locks ? navigator.locks.request("apotek-refresh", exchange) : exchange()
  ).finally(() => {
    refreshing = null;
  });
  return refreshing;
}

export async function startSession() {
  if (pendingLogout.exists()) {
    if (track(await authCall("/auth/logout")).ok) pendingLogout.clear();
    return end("");
  }
  const result = await refreshSession();
  if (!result.ok && state.status !== "signed-out") set({ status: "unreachable" });
}

connection.subscribe(() => {
  if (connection.get().online && state.status === "unreachable") void startSession();
});

export async function signIn({ username, password }) {
  const result = track(await authCall("/auth/login", { username, password, deviceLabel: isNative ? "Aplikasi" : "Browser" }));
  if (result.ok) {
    pendingLogout.clear();
    await adopt(result.data);
  }
  return result;
}

/** Layar langsung terkunci dan data di memori dibuang, walau server belum bisa dihubungi. */
export async function signOut() {
  const refreshToken = isNative ? await vault.read() : undefined;
  if (isNative) await vault.clear();
  pendingLogout.mark();
  end("");
  const result = track(await authCall("/auth/logout", refreshToken ? { refreshToken } : {}));
  if (result.ok) pendingLogout.clear();
}

export const session = {
  get: () => state,
  subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  token: () => accessToken,
  /** Profil terbaru dari server, misalnya setelah izin diubah admin. */
  setUser: (user) => set({ user }),
  /** Hanya untuk driver MOCK. */
  startDemo: (user) => set({ status: "signed-in", user, notice: "" }),
};

/** `required` berupa satu kode izin, atau daftar yang salah satunya cukup. */
export function can(user, required) {
  if (!required) return Boolean(user);
  return [required].flat().some((code) => user?.permissions?.includes(code));
}
