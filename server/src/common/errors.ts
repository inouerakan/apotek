const STATUS = {
  VALIDATION_ERROR: 422,
  PAYMENT_INSUFFICIENT: 422,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  PASSWORD_CHANGE_REQUIRED: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  VERSION_CONFLICT: 409,
  IDEMPOTENCY_CONFLICT: 409,
  INSUFFICIENT_STOCK: 409,
  BATCH_EXPIRED: 409,
  PRICE_NOT_SET: 409,
  LIMIT_EXCEEDED: 409,
  PRESCRIPTION_LOCKED: 409,
  ALREADY_VOIDED: 409,
  DUPLICATE_MEDICAL_RECORD_NO: 409,
  DUPLICATE_NIK: 409,
  DUPLICATE_INVOICE: 409,
  RATE_LIMITED: 429,
  INTERNAL_ERROR: 500,
  SERVICE_UNAVAILABLE: 503,
} as const;

export type ErrorCode = keyof typeof STATUS;

/** Kesalahan yang aman ditampilkan ke pengguna. */
export class AppError extends Error {
  readonly status: number;

  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = "AppError";
    this.status = STATUS[code];
  }
}

export const notFound = (what: string) => new AppError("NOT_FOUND", `${what} tidak ditemukan.`);

export const invalid = (message: string, fields: Record<string, string> = {}) =>
  new AppError("VALIDATION_ERROR", message, { fields });

export const versionConflict = () =>
  new AppError("VERSION_CONFLICT", "Data baru saja diperbarui dari perangkat lain. Muat ulang lalu coba lagi.");
