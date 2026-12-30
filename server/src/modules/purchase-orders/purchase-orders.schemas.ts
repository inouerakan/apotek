import { z } from "zod";
import {
  dateRange,
  dateText,
  optionalText,
  pagination,
  quantity,
  queryFlag,
  reasonText,
  requiredText,
  search,
  uuid,
} from "../../common/validation.js";
import { purchaseOrderSource, purchaseOrderStatus, purchaseOrderType } from "../../db/schema/index.js";

export const orderType = z.enum(purchaseOrderType.enumValues);
const source = z.enum(purchaseOrderSource.enumValues);
const expectedVersion = z.number().int().min(1);

const item = z.strictObject({
  medicineId: uuid,
  /** Default satuan dasar. Satuan lain harus punya konversi pada obat ini. */
  unitId: uuid.nullish(),
  quantity: quantity("Jumlah"),
  notes: optionalText("Keterangan", 200),
});

const letter = {
  /** Hanya surat manual, disalin dari surat aslinya. Nomor surat digital dibuat server. */
  orderNo: optionalText("Nomor surat", 60),
  supplierId: uuid,
  orderDate: dateText("Tanggal surat"),
  notes: optionalText("Catatan", 500),
  items: z
    .array(item)
    .min(1, "Surat pesanan harus berisi minimal satu obat.")
    .max(200, "Maksimal 200 baris per surat.")
    .refine(
      (rows) => new Set(rows.map((row) => row.medicineId)).size === rows.length,
      "Satu obat hanya boleh ditulis satu kali dalam surat yang sama.",
    ),
};

export const createOrderBody = z.strictObject({ source, orderType, ...letter });
/** Isi surat dikirim utuh, sama seperti draf faktur. */
export const updateOrderBody = z.strictObject({ expectedVersion, ...letter });
export const transitionBody = z.strictObject({ expectedVersion });
export const reasonedBody = z.strictObject({ expectedVersion, reason: reasonText() });

export const listOrdersQuery = z.strictObject({
  ...pagination,
  ...dateRange,
  search,
  type: orderType.optional(),
  source: source.optional(),
  status: z.enum(purchaseOrderStatus.enumValues).optional(),
  supplierId: uuid.optional(),
  /** Hanya surat yang barangnya masih ditunggu. */
  receivable: queryFlag.optional(),
});

export const letterQuery = z.strictObject({ revision: z.coerce.number().int().min(0).optional() });
export const templateParams = z.strictObject({ type: orderType });

export const attachmentParams = z.strictObject({ id: uuid, attachmentId: uuid });
export const attachmentBody = z.strictObject({
  fileName: requiredText("Nama berkas", 200),
  contentBase64: z.string({ error: "Isi berkas wajib dikirim." }).min(1, "Berkas ini kosong."),
  description: optionalText("Keterangan", 200),
});
export const removeAttachmentBody = z.strictObject({ reason: reasonText() });

export type CreateOrderInput = z.output<typeof createOrderBody>;
export type UpdateOrderInput = z.output<typeof updateOrderBody>;
export type ListOrdersQuery = z.output<typeof listOrdersQuery>;
export type AttachmentInput = z.output<typeof attachmentBody>;
