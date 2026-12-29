import { and, count, eq } from "drizzle-orm";
import type { Executor } from "../../db/client.js";
import { documentPrints } from "../../db/schema/index.js";

export const DOCUMENT_TYPES = ["PRESCRIPTION", "APOGRAPH", "RECEIPT"] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

/** Berapa kali dokumen ini pernah dicetak; lebih dari nol berarti cetakan berikutnya adalah cetak ulang. */
export async function printCount(db: Executor, type: DocumentType, referenceId: string): Promise<number> {
  const [row] = await db
    .select({ prints: count() })
    .from(documentPrints)
    .where(and(eq(documentPrints.documentType, type), eq(documentPrints.referenceId, referenceId)));
  return row!.prints;
}
