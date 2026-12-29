import { useCallback } from "react";
import { useDebounced, useQuery } from "../../hooks/useApp";

/**
 * Hitungan server untuk transaksi yang sedang disusun. `send(body)` harus stabil; `body` null berarti belum ada isinya.
 * `isCurrent` bernilai false selama angka di layar belum sesuai dengan isi terakhir, jadi belum boleh dibayar.
 */
export function useQuote(send, body) {
  const wanted = body ? JSON.stringify(body) : "";
  const settled = useDebounced(wanted, 200);
  const load = useCallback(() => send(JSON.parse(settled)), [send, settled]);
  const query = useQuery(settled ? load : null);
  return {
    data: wanted ? query.data : null,
    error: wanted ? query.error : null,
    isCurrent: Boolean(wanted) && wanted === settled && !query.loading && !query.error && query.data !== null,
    reload: query.reload,
  };
}
