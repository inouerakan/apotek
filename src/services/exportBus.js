import { useEffect, useMemo } from "react";

const listeners = new Set();
let current = null;

export const exportBus = {
  get() {
    return current;
  },
  set(config) {
    current = config;
    for (const listener of [...listeners]) listener();
  },
  subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

/** Mendaftarkan aksi ekspor halaman aktif ke tombol aksi cepat di kiri tengah layar. */
export function usePageExport(config) {
  const key = JSON.stringify(config ?? null);
  const stable = useMemo(() => (key === "null" ? null : JSON.parse(key)), [key]);
  useEffect(() => {
    exportBus.set(stable);
    return () => exportBus.set(null);
  }, [stable]);
}
