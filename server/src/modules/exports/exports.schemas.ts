import { z } from "zod";
import { dateRange, pagination, uuid } from "../../common/validation.js";
import { exportFormat } from "../../db/schema/index.js";
import { movementFilters, stockFilters } from "../inventory/inventory.schemas.js";
import { prescriptionFilters } from "../prescriptions/prescriptions.schemas.js";
import { invoiceFilters } from "../purchases/purchases.schemas.js";
import { saleFilters, saleStatus } from "../sales/sales.schemas.js";

/** Saringan ekspor memakai nama dan nilai yang sama dengan query daftarnya di layar. */
const job = <T extends string, F extends z.ZodRawShape>(type: T, filters: F) =>
  z.strictObject({
    type: z.literal(type),
    format: z.enum(exportFormat.enumValues),
    filters: z.strictObject(filters).prefault({} as never),
  });

const sales = { ...saleFilters, status: saleStatus };

export const createExportBody = z.discriminatedUnion("type", [
  job("SALES", sales),
  job("SALE_ITEMS", sales),
  job("PROFIT", { ...dateRange, medicineId: uuid.optional() }),
  job("STOCK", stockFilters),
  job("STOCK_MOVEMENTS", movementFilters),
  job("PURCHASES", invoiceFilters),
  job("PRESCRIPTIONS", prescriptionFilters),
]);

export const listExportsQuery = z.strictObject(pagination);

export type CreateExportInput = z.output<typeof createExportBody>;
export type ExportType = CreateExportInput["type"];
export type FiltersOf<T extends ExportType> = Extract<CreateExportInput, { type: T }>["filters"];
