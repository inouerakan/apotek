import { sql } from "drizzle-orm";
import type { Tx } from "../db/client.js";

type Sequence =
  | "purchase_no_seq"
  | "adjustment_no_seq"
  | "prescription_no_seq"
  | "receipt_no_seq"
  | "order_regular_no_seq"
  | "order_psychotropic_no_seq"
  | "order_oot_no_seq"
  | "order_precursor_no_seq";

/**
 * Nomor dokumen dari sequence PostgreSQL: unik tanpa antrean kunci antarperangkat.
 * Nomor yang transaksinya batal tidak dipakai ulang, jadi urutannya bisa berlubang.
 */
export async function nextDocumentNo(tx: Tx, sequence: Sequence, prefix: string, today: string): Promise<string> {
  const result = await tx.execute<{ no: string }>(
    sql`select lpad(nextval(${sequence}::regclass)::text, 5, '0') as no`,
  );
  return `${prefix}-${today.slice(2).replaceAll("-", "")}-${result.rows[0]!.no}`;
}
