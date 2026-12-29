import { connection } from "./connection";

/** Memberi tahu semua daftar di layar untuk memuat ulang: tombol sinkron, koneksi pulih, atau aplikasi dibuka kembali. */
const listeners = new Set();
const STALE_AFTER_MS = 60_000;
let hiddenAt = null;

export const refreshBus = {
  emit() {
    for (const listener of [...listeners]) listener();
  },
  subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

let wasOnline = true;
connection.subscribe(() => {
  const { online } = connection.get();
  if (online && !wasOnline) refreshBus.emit();
  wasOnline = online;
});

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) hiddenAt = Date.now();
    else if (hiddenAt && Date.now() - hiddenAt > STALE_AFTER_MS) refreshBus.emit();
  });
}
