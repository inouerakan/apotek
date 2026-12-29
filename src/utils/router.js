import { useSyncExternalStore } from "react";

/** Rute ada di hash, misalnya #/resep/<id>, sehingga tombol Kembali di browser dan Android ikut bekerja. */
const DEFAULT_ROUTE = Object.freeze({ page: "", params: [] });

let hash = null;
let route = DEFAULT_ROUTE;

/** Objek yang sama selama hash tidak berubah, supaya aman dipakai useSyncExternalStore. */
export function getRoute() {
  if (window.location.hash !== hash) {
    hash = window.location.hash;
    const [page = "", ...params] = hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
    route = { page, params };
  }
  return route;
}

/**
 * `from` adalah params halaman yang meminta. Isi bila permintaannya datang dari effect atau setelah menunggu server:
 * bila pengguna sudah pindah lebih dulu, alamat barunya tidak ditimpa.
 */
export function navigate(path, { replace = false, from } = {}) {
  if (from && from !== getRoute().params) return;
  const next = `#/${path}`;
  if (next === window.location.hash) return;
  if (!replace) {
    window.location.hash = next;
    return;
  }
  window.history.replaceState(null, "", next);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}

function subscribe(listener) {
  window.addEventListener("hashchange", listener);
  return () => window.removeEventListener("hashchange", listener);
}

export const useRoute = () => useSyncExternalStore(subscribe, getRoute);
