import { eq } from "drizzle-orm";
import { audit } from "../../common/audit.js";
import type { Context, PublicContext } from "../../common/context.js";
import { moneyToNumber } from "../../common/decimal.js";
import { AppError, versionConflict } from "../../common/errors.js";
import { inTransaction, type Executor } from "../../db/client.js";
import { pharmacySettings } from "../../db/schema/index.js";

export type PharmacySettings = typeof pharmacySettings.$inferSelect;

export async function activeSettings(db: Executor): Promise<PharmacySettings> {
  const [settings] = await db.select().from(pharmacySettings).where(eq(pharmacySettings.isActive, true));
  if (!settings) throw new Error("pharmacy_settings kosong; jalankan npm run db:migrate.");
  return settings;
}

const isComplete = (settings: PharmacySettings) =>
  Boolean(settings.address && settings.siaNo && settings.pharmacistName && settings.sipaNo);

export const profileDto = (settings: PharmacySettings) => ({
  pharmacy_name: settings.pharmacyName,
  address: settings.address,
  city: settings.city,
  phone: settings.phone,
  sia_no: settings.siaNo,
  pharmacist_name: settings.pharmacistName,
  sipa_no: settings.sipaNo,
  receipt_footer: settings.receiptFooter,
  receipt_paper_width: settings.receiptPaperWidth,
  /** False selama identitas resmi belum lengkap; dokumen cetak menampilkan peringatan. */
  is_complete: isComplete(settings),
  /** Null selama apoteker belum memeriksa identitas dan format surat pesanan; suratnya bertanda SAMPLE. */
  order_letters_verified_at: settings.orderLettersVerifiedAt,
  updated_at: settings.updatedAt,
});

export const getProfile = async (ctx: PublicContext) => profileDto(await activeSettings(ctx.db));

export const getConsultationFee = async (ctx: PublicContext) => {
  const settings = await activeSettings(ctx.db);
  return { amount: moneyToNumber(settings.defaultConsultationFee), updated_at: settings.updatedAt };
};

type Changes = Partial<typeof pharmacySettings.$inferInsert>;

async function change(ctx: Context, action: string, changes: (before: PharmacySettings) => Changes) {
  await inTransaction(ctx.db, async (tx) => {
    const [before] = await tx.select().from(pharmacySettings).where(eq(pharmacySettings.isActive, true)).for("update");
    const [after] = await tx
      .update(pharmacySettings)
      .set({ ...changes(before!), updatedAt: ctx.now, updatedBy: ctx.actor.userId })
      .where(eq(pharmacySettings.id, before!.id))
      .returning();
    await audit(tx, ctx, { action, entityType: "pharmacy_settings", entityId: before!.id, before, after });
  });
}

/** Yang tercetak di surat pesanan. Bila salah satunya berubah, apoteker harus memeriksanya lagi. */
const LETTER_IDENTITY = ["pharmacyName", "address", "city", "phone", "siaNo", "pharmacistName", "sipaNo"] as const;

export async function updateProfile(
  ctx: Context,
  input: Partial<Pick<PharmacySettings, (typeof LETTER_IDENTITY)[number] | "receiptFooter" | "receiptPaperWidth">>,
) {
  await change(ctx, "settings.profile_update", (before) => ({
    ...input,
    ...(LETTER_IDENTITY.some((key) => input[key] !== undefined && input[key] !== before[key])
      ? { orderLettersVerifiedAt: null, orderLettersVerifiedBy: null }
      : {}),
  }));
  return getProfile(ctx);
}

/** Apoteker menyatakan identitas apotek dan format keempat surat pesanan sudah benar. */
export async function verifyOrderLetters(ctx: Context, expectedUpdatedAt: string) {
  await change(ctx, "settings.order_letters_verify", (before) => {
    if (before.updatedAt.getTime() !== Date.parse(expectedUpdatedAt)) throw versionConflict();
    if (!isComplete(before) || !before.city) {
      throw new AppError("CONFLICT", "Lengkapi alamat, kota, nomor SIA, nama apoteker, dan nomor SIPA di Profil apotek dulu.");
    }
    return { orderLettersVerifiedAt: ctx.now, orderLettersVerifiedBy: ctx.actor.userId };
  });
  return getProfile(ctx);
}

/** Tarif baru hanya berlaku untuk resep yang dibuat setelahnya; resep lama memakai snapshot. */
export async function updateConsultationFee(ctx: Context, amount: bigint) {
  await change(ctx, "settings.consultation_fee_update", () => ({ defaultConsultationFee: amount }));
  return getConsultationFee(ctx);
}
