import { eq } from "drizzle-orm";
import { AppError, notFound } from "../../common/errors.js";
import type { Tx } from "../../db/client.js";
import { suppliers } from "../../db/schema/index.js";

/** Supplier yang boleh dipakai dokumen baru. */
export async function activeSupplier(tx: Tx, supplierId: string) {
  const [supplier] = await tx.select().from(suppliers).where(eq(suppliers.id, supplierId));
  if (!supplier) throw notFound("Supplier");
  if (!supplier.isActive) throw new AppError("CONFLICT", `Supplier ${supplier.name} sudah dinonaktifkan.`);
  return supplier;
}
