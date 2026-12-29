import { APP_CONFIG, IS_MOCK } from "./config";

/**
 * Status koneksi ke server, dipakai banner, tombol tulis, dan apiClient.
 * Aplikasi hanya bisa membaca selama `online` bernilai false.
 */
const PROBE_DELAYS_MS = [2_000, 4_000, 8_000, 15_000];

let state = { online: true, since: Date.now() };
let probeTimer = null;
let attempt = 0;
const listeners = new Set();

function update(online) {
  if (state.online === online) return;
  state = { online, since: Date.now() };
  for (const listener of [...listeners]) listener();
}

async function probe() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5_000);
  try {
    const url = new URL("/health/ready", APP_CONFIG.API_BASE_URL);
    const response = await fetch(url, { signal: controller.signal, cache: "no-store" });
    if (response.ok) return connection.reportSuccess();
  } catch {
    // Belum pulih; dicoba lagi di bawah.
  } finally {
    clearTimeout(timer);
  }
  scheduleProbe();
}

function scheduleProbe(delay = PROBE_DELAYS_MS[Math.min(attempt, PROBE_DELAYS_MS.length - 1)]) {
  clearTimeout(probeTimer);
  attempt += 1;
  probeTimer = setTimeout(probe, delay);
}

export const connection = {
  get: () => state,
  subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  /** Server menjawab, apa pun isi jawabannya. */
  reportSuccess() {
    clearTimeout(probeTimer);
    attempt = 0;
    update(true);
  },
  reportFailure() {
    if (IS_MOCK) return;
    const wasOnline = state.online;
    update(false);
    if (wasOnline) scheduleProbe();
  },
  /** Tombol "Coba sekarang". */
  probeNow() {
    attempt = 0;
    scheduleProbe(0);
  },
};

if (typeof window !== "undefined") {
  window.addEventListener("online", () => state.online || connection.probeNow());
  // Jaringan perangkat putus: langsung diberi tahu, tidak menunggu permintaan berikutnya gagal.
  window.addEventListener("offline", () => connection.reportFailure());
}
