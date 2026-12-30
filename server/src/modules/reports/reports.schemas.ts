import { z } from "zod";
import { dateRange, uuid } from "../../common/validation.js";

export const salesReportQuery = z.strictObject({
  ...dateRange,
  groupBy: z.enum(["day", "medicine", "cashier"]).default("day"),
  cashierId: uuid.optional(),
  medicineId: uuid.optional(),
});
export const profitReportQuery = z.strictObject({ ...dateRange, medicineId: uuid.optional() });
export const inventoryReportQuery = z.strictObject({ ...dateRange, medicineId: uuid.optional() });
export const prescriptionReportQuery = z.strictObject({ ...dateRange, doctorId: uuid.optional() });

export type SalesReportQuery = z.output<typeof salesReportQuery>;
export type ProfitReportQuery = z.output<typeof profitReportQuery>;
export type InventoryReportQuery = z.output<typeof inventoryReportQuery>;
export type PrescriptionReportQuery = z.output<typeof prescriptionReportQuery>;
