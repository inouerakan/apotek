import { eq } from "drizzle-orm";
import { audit } from "../../common/audit.js";
import type { Context, PublicContext } from "../../common/context.js";
import { moneyToNumber } from "../../common/decimal.js";
import { inTransaction, type Executor } from "../../db/client.js";
import { pharmacySettings } from "../../db/schema/index.js";

export type PharmacySettings = typeof pharmacySettings.$inferSelect;

export async function activeSettings(db: Executor): Promise<PharmacySettings> {
  const [settings] = await db.select().from(pharmacySettings).where(eq(pharmacySettings.isActive, true));
  if (!settings) throw new Error("pharmacy_settings kosong; jalankan npm run db:migrate.");
  return settings;
}

export const profileDto = (settings: PharmacySettings) => ({
  pharmacy_name: settings.pharmacyName,
  address: settings.address,
  phone: settings.phone,
  sia_no: settings.siaNo,
  pharmacist_name: settings.pharmacistName,
  sipa_no: settings.sipaNo,
  receipt_footer: settings.receiptFooter,
  receipt_paper_width: settings.receiptPaperWidth,
  /** False selama identitas resmi belum lengkap; dokumen cetak menampilkan peringatan. */
  is_complete: Boolean(settings.address && settings.siaNo && settings.pharmacistName && settings.sipaNo),
  updated_at: settings.updatedAt,
});

export const getProfile = async (ctx: PublicContext) => profileDto(await activeSettings(ctx.db));

export const getConsultationFee = async (ctx: PublicContext) => {
  const settings = await activeSettings(ctx.db);
  return { amount: moneyToNumber(settings.defaultConsultationFee), updated_at: settings.updatedAt };
};

async function change(ctx: Context, action: string, changes: Partial<typeof pharmacySettings.$inferInsert>) {
  await inTransaction(ctx.db, async (tx) => {
    const [before] = await tx.select().from(pharmacySettings).where(eq(pharmacySettings.isActive, true)).for("update");
    const [after] = await tx
      .update(pharmacySettings)
      .set({ ...changes, updatedAt: ctx.now, updatedBy: ctx.actor.userId })
      .where(eq(pharmacySettings.id, before!.id))
      .returning();
    await audit(tx, ctx, { action, entityType: "pharmacy_settings", entityId: before!.id, before, after });
  });
}

export async function updateProfile(
  ctx: Context,
  input: Partial<
    Pick<
      PharmacySettings,
      | "pharmacyName"
      | "address"
      | "phone"
      | "siaNo"
      | "pharmacistName"
      | "sipaNo"
      | "receiptFooter"
      | "receiptPaperWidth"
    >
  >,
) {
  await change(ctx, "settings.profile_update", input);
  return getProfile(ctx);
}

/** Tarif baru hanya berlaku untuk resep yang dibuat setelahnya; resep lama memakai snapshot. */
export async function updateConsultationFee(ctx: Context, amount: bigint) {
  await change(ctx, "settings.consultation_fee_update", { defaultConsultationFee: amount });
  return getConsultationFee(ctx);
}
