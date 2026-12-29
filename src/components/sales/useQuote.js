import { useCallback } from "react";
import { useDebounced, useQuery } from "../../hooks/useApp";
import { ERROR_CODES } from "../../services";

/**
 * Hitungan server untuk transaksi yang sedang disusun. `send(body)` harus stabil; `body` null berarti belum ada isinya.
 * `isCurrent` bernilai false selama angka di layar belum sesuai dengan isi terakhir, jadi belum boleh dibayar.
 */
export function useQuote(send, body) {
  const wanted = body ? JSON.stringify(body) : "";
  const settled = useDebounced(wanted, 200);
  const load = useCallback(() => send(JSON.parse(settled)), [send, settled]);
  const query = useQuery(settled ? load : null);
  let error = wanted ? query.error : null;
  // Hitungan dikirim sebagai POST, tetapi tidak menyimpan apa pun. Pesan "periksa apakah data sudah tersimpan" keliru di sini.
  if (error?.uncertain || error?.code === ERROR_CODES.NETWORK_ERROR) {
    error = { ...error, error: "Total belum bisa dihitung karena server tidak menjawab." };
  }
  return {
    data: wanted ? query.data : null,
    error,
    isCurrent: Boolean(wanted) && wanted === settled && !query.loading && !query.error && query.data !== null,
    reload: query.reload,
  };
}
