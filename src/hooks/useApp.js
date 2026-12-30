import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { connection } from "../services/connection";
import { newIdempotencyKey } from "../services/apiClient";
import { refreshBus } from "../services/refreshBus";
import { can, session } from "../services/session";

export const useSession = () => useSyncExternalStore(session.subscribe, session.get);
export const useConnection = () => useSyncExternalStore(connection.subscribe, connection.get);

/** const allow = useCan(); allow("sales.create"); allow(["sales.read", "dispensing.read"]) */
export function useCan() {
  const { user } = useSession();
  return useCallback((required) => can(user, required), [user]);
}

const EMPTY_QUERY = { data: null, meta: null, error: null, stale: false };

/**
 * Memuat data lewat service. Jawaban dari pemuatan lama diabaikan bila ada yang lebih baru.
 * `load` harus stabil (useCallback); null berarti belum ada yang perlu dimuat.
 *
 * Saat `load` berganti, daftar tetap menampilkan isi lama sampai yang baru datang. Untuk detail satu pasien,
 * resep, atau dokumen, pakai `keepPrevious: false` supaya data orang lain tidak pernah tampil sesaat.
 */
export function useQuery(load, { keepPrevious = true } = {}) {
  const [state, setState] = useState({ ...EMPTY_QUERY, loading: Boolean(load), source: load });
  const latest = useRef(0);
  const shown = useRef(load);

  const reload = useCallback(async () => {
    // Dipanggil dari pekerjaan yang dimulai sebelum `load` berganti, misalnya mencetak dokumen sebelumnya.
    if (shown.current !== load) return null;
    const ticket = ++latest.current;
    if (!load) {
      setState({ ...EMPTY_QUERY, loading: false, source: load });
      return null;
    }
    setState((current) => ({
      ...(keepPrevious || current.source === load ? current : EMPTY_QUERY),
      loading: true,
      source: load,
    }));
    const result = await load();
    if (ticket !== latest.current) return result;
    setState((current) => ({
      ...(result.ok
        ? { data: result.data, meta: result.meta ?? null, error: null, stale: Boolean(result.stale) }
        : { ...current, error: result }),
      loading: false,
      source: load,
    }));
    return result;
  }, [load, keepPrevious]);

  useEffect(() => {
    shown.current = load;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- layar menyamakan diri dengan server, dan tanda memuat harus langsung tampil
    void reload();
    const unsubscribe = refreshBus.subscribe(reload);
    return () => {
      unsubscribe();
      latest.current += 1;
    };
  }, [reload, load]);

  // Render pertama setelah `load` berganti terjadi sebelum efek di atas berjalan.
  if (!keepPrevious && state.source !== load) return { ...EMPTY_QUERY, loading: Boolean(load), reload };
  return { ...state, reload };
}

/** Nilai yang baru berubah setelah pengguna berhenti mengetik. */
export function useDebounced(value, delayMs = 250) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return settled;
}

/**
 * State formulir. Pesan validasi server (`details.fields`) dipasang di isian yang bersangkutan.
 * `submit(send)` menjalankan `send(values)` sekali pada satu waktu.
 */
export function useForm(initial) {
  const [values, setValues] = useState(initial);
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(false);

  const set = useCallback((name, value) => {
    setValues((current) => ({ ...current, [name]: value }));
    setError(null);
  }, []);
  const field = (name) => ({
    value: values[name] ?? "",
    onChange: (event) => set(name, event.target.value),
    error: error?.details?.fields?.[name],
  });
  const submit = async (send) => {
    if (pending) return null;
    setPending(true);
    setError(null);
    const result = await send(values);
    setPending(false);
    if (!result.ok) setError(result);
    return result;
  };
  return { values, set, setValues, field, error, setError, pending, submit };
}

/** Transaksi yang hasilnya belum pasti. Disimpan di luar komponen supaya tidak hilang saat pindah halaman. */
const unsettled = new Map();

/** Server menolak isi transaksinya. Sesi habis (401), antrean penuh (429), dan galat 5xx belum menjawab apa pun. */
const isRejected = ({ status }) => status >= 400 && status < 500 && ![401, 408, 429].includes(status);

export const hasUnsettledTransaction = () => unsettled.size > 0;

if (typeof window !== "undefined") {
  window.addEventListener("beforeunload", (event) => {
    if (hasUnsettledTransaction()) event.preventDefault();
  });
}

let transactionOwner = null;
session.subscribe(() => {
  const owner = session.get().user?.id ?? null;
  if (owner && owner !== transactionOwner) {
    unsettled.clear();
    transactionOwner = owner;
  }
});

/**
 * Transaksi yang tidak boleh tercatat dua kali. `send(payload, idempotencyKey)` dipanggil dengan isi dan kunci
 * yang sama sampai hasilnya pasti. Selama `uncertain`, layar mengunci isinya dan hanya menawarkan "Coba lagi".
 */
export function useTransaction(name, send) {
  const [state, setState] = useState(() => ({ pending: false, uncertain: unsettled.has(name), error: null }));

  const submit = useCallback(
    async (payload) => {
      const retrying = unsettled.has(name);
      if (!retrying) unsettled.set(name, { payload, key: newIdempotencyKey() });
      const entry = unsettled.get(name);
      setState((current) => ({ ...current, pending: true, error: null }));
      const result = await send(entry.payload, entry.key);
      const uncertain = !result.ok && Boolean(result.uncertain || (retrying && !isRejected(result)));
      if (!uncertain) unsettled.delete(name);
      setState({ pending: false, uncertain, error: result.ok ? null : result });
      return result;
    },
    [name, send]
  );
  return { ...state, submit };
}
