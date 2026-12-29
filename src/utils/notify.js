import { useSyncExternalStore } from "react";

/** Pesan singkat di tepi layar. Satu pesan pada satu waktu; yang terbaru menggantikan yang lama. */
const EMPTY = { message: "", tone: "success" };
let toast = EMPTY;
let timer = null;
const listeners = new Set();

function show(next) {
  toast = next;
  for (const listener of [...listeners]) listener();
}

export function dismissToast() {
  clearTimeout(timer);
  show(EMPTY);
}

/** tone: success | info | error */
export function notify(message, tone = "success") {
  clearTimeout(timer);
  show({ message, tone });
  timer = setTimeout(dismissToast, tone === "error" ? 6_000 : 3_500);
}

/** Memberi tahu kegagalan sebuah aksi. Mengembalikan `result.ok` supaya bisa langsung dipakai di `if`. */
export function notifyResult(result, successMessage) {
  if (result.ok) {
    if (successMessage) notify(successMessage);
  } else {
    notify(result.error, "error");
  }
  return result.ok;
}

export const useToast = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => toast
  );
