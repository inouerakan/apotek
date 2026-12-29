import { sql } from "drizzle-orm";
import { bigint, customType, timestamp, uuid } from "drizzle-orm/pg-core";
import { formatQty, formatRate, qtyFromDb, rateFromDb } from "../common/decimal.js";

/** numeric(18,3) ↔ bigint per-seribu. */
export const qty = customType<{ data: bigint; driverData: string }>({
  dataType: () => "numeric(18, 3)",
  fromDriver: qtyFromDb,
  toDriver: formatQty,
});

/** numeric(18,4) ↔ bigint per-sepuluh-ribu. */
export const rate = customType<{ data: bigint; driverData: string }>({
  dataType: () => "numeric(18, 4)",
  fromDriver: rateFromDb,
  toDriver: formatRate,
});

export const rupiah = (name: string) => bigint(name, { mode: "bigint" });
export const instant = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
export const id = () => uuid("id").primaryKey().defaultRandom();
export const createdAt = () => instant("created_at").notNull().defaultNow();
export const updatedAt = () => instant("updated_at").notNull().defaultNow();
export const zero = sql`0`;
