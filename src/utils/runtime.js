/** Lingkungan tempat aplikasi berjalan. */
export const isTauriRuntime = () =>
  typeof window !== "undefined" && Boolean(window.__TAURI_INTERNALS__ || window.__TAURI__);

export const isAndroid = () => typeof navigator !== "undefined" && /android/i.test(navigator.userAgent || "");
