import type { FastifyError, FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { AppError, type ErrorCode } from "../common/errors.js";
import { databaseError, isDatabaseUnreachable } from "../db/client.js";

/** Pelanggaran unique constraint yang punya arti bagi pengguna. */
const UNIQUE_VIOLATIONS: Record<string, [ErrorCode, string]> = {
  patients_medical_record_no_uq: ["DUPLICATE_MEDICAL_RECORD_NO", "No. RM sudah dipakai pasien lain."],
  patients_nik_uq: ["DUPLICATE_NIK", "NIK sudah terdaftar pada pasien lain."],
  users_username_uq: ["CONFLICT", "Username sudah dipakai."],
  users_email_uq: ["CONFLICT", "Email sudah dipakai."],
  doctors_user_id_unique: ["CONFLICT", "Akun tersebut sudah terhubung ke dokter lain."],
  medicine_categories_name_uq: ["CONFLICT", "Nama kategori sudah ada."],
  units_code_uq: ["CONFLICT", "Kode satuan sudah ada."],
  medicines_sku_uq: ["CONFLICT", "SKU sudah dipakai obat lain."],
  medicines_barcode_uq: ["CONFLICT", "Barcode sudah dipakai obat lain."],
  medicines_identity_uq: ["CONFLICT", "Obat dengan nama, kekuatan, sediaan, dan satuan yang sama sudah ada."],
  medicine_unit_conversions_active_uq: ["CONFLICT", "Konversi untuk satuan ini sudah ada."],
  medicine_prices_current_uq: ["CONFLICT", "Harga baru saja diubah dari perangkat lain. Muat ulang lalu coba lagi."],
  purchase_invoices_supplier_no_uq: ["DUPLICATE_INVOICE", "Nomor faktur supplier ini sudah tercatat."],
  purchase_orders_no_uq: ["CONFLICT", "Nomor surat ini sudah dipakai surat lain dengan jenis dan tahun yang sama."],
  stock_movements_receipt_uq: ["CONFLICT", "Barang di baris faktur ini sudah masuk stok."],
  sales_idempotency_key_unique: ["IDEMPOTENCY_CONFLICT", "Kunci transaksi ini sudah pernah dipakai."],
  sale_voids_sale_id_unique: ["ALREADY_VOIDED", "Transaksi ini sudah di-void."],
  stock_movements_reversal_of_id_unique: ["ALREADY_VOIDED", "Mutasi stok ini sudah dibalik."],
};

function translate(error: unknown): AppError | null {
  if (error instanceof AppError) return error;

  const database = databaseError(error);
  if (database?.code === "23505") {
    const [code, message] = UNIQUE_VIOLATIONS[database.constraint ?? ""] ?? ["CONFLICT", "Data yang sama sudah ada."];
    return new AppError(code, message);
  }
  if (database?.code === "23503") return new AppError("VALIDATION_ERROR", "Data yang dirujuk tidak ditemukan.");
  if (database?.code === "40001" || database?.code === "40P01" || database?.code === "55P03") {
    return new AppError("CONFLICT", "Data sedang dipakai perangkat lain. Coba lagi beberapa saat.");
  }

  const status = (error as FastifyError).statusCode;
  if (status === 429) return new AppError("RATE_LIMITED", "Terlalu banyak permintaan. Coba lagi beberapa saat.");
  if (status === 413) return new AppError("VALIDATION_ERROR", "Ukuran kiriman melebihi batas server.");
  if (status !== undefined && status >= 400 && status < 500) {
    return new AppError("VALIDATION_ERROR", "Format permintaan tidak valid.");
  }
  return null;
}

export function installErrorHandling(app: FastifyInstance) {
  const send = (request: FastifyRequest, reply: FastifyReply, error: AppError) =>
    reply.code(error.status).send({
      ok: false,
      code: error.code,
      error: error.message,
      details: error.details,
      meta: { requestId: request.id },
    });

  app.setErrorHandler((error, request, reply) => {
    const known = translate(error);
    if (known) return send(request, reply, known);
    // Rincian hanya ke log; client menerima nomor permintaan untuk dilaporkan.
    request.log.error({ err: error }, "kesalahan tak terduga");
    return send(
      request,
      reply,
      isDatabaseUnreachable(error)
        ? new AppError("SERVICE_UNAVAILABLE", "Server sedang tidak bisa membuka data. Coba lagi beberapa saat.")
        : new AppError("INTERNAL_ERROR", "Terjadi kesalahan di server. Hubungi admin."),
    );
  });

  app.setNotFoundHandler((request, reply) =>
    send(request, reply, new AppError("NOT_FOUND", "Alamat API tidak ditemukan.")),
  );
}
