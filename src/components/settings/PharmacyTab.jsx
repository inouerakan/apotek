import React from "react";
import { TriangleAlert } from "lucide-react";
import { useCan, useForm, useQuery } from "../../hooks/useApp";
import { getConsultationFee, getPharmacyProfile, setConsultationFee, updatePharmacyProfile } from "../../services";
import { formatRupiah } from "../../utils/format";
import { notify } from "../../utils/notify";
import { FormError, Notice, QueryView, Section } from "../common";
import { Button, Card, MoneyInput, PillInput, SelectInput, Textarea } from "../ui";

export function PharmacyTab() {
  const profile = useQuery(getPharmacyProfile);
  const fee = useQuery(getConsultationFee);
  return (
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] gap-5 items-start">
      <Card>
        <QueryView query={profile}>{(data) => <ProfileForm key={data.updated_at} profile={data} onSaved={profile.reload} />}</QueryView>
      </Card>
      <Card>
        <QueryView query={fee}>{(data) => <FeeForm key={data.updated_at} amount={data.amount} onSaved={fee.reload} />}</QueryView>
      </Card>
    </div>
  );
}

function ProfileForm({ profile, onSaved }) {
  const canManage = useCan()("settings.pharmacy.manage");
  const form = useForm({
    pharmacyName: profile.pharmacy_name,
    address: profile.address ?? "",
    city: profile.city ?? "",
    phone: profile.phone ?? "",
    siaNo: profile.sia_no ?? "",
    pharmacistName: profile.pharmacist_name ?? "",
    sipaNo: profile.sipa_no ?? "",
    receiptFooter: profile.receipt_footer ?? "",
    receiptPaperWidth: String(profile.receipt_paper_width),
  });

  async function save(event) {
    event.preventDefault();
    const result = await form.submit((values) => updatePharmacyProfile({ ...values, receiptPaperWidth: Number(values.receiptPaperWidth) }));
    if (!result?.ok) return;
    notify("Profil apotek disimpan.");
    onSaved();
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <Section title="Profil apotek">
        <p className="text-[13px] text-[#5C5C60]">Tercetak di kop struk, salinan resep, surat resep, dan surat pesanan.</p>
        {!profile.is_complete && (
          <Notice tone="warning" icon={TriangleAlert}>
            Alamat, telepon, SIA, nama apoteker, dan SIPA belum lengkap. Lengkapi sebelum mencetak dokumen untuk pasien.
          </Notice>
        )}
        <FormError error={form.error} />
      </Section>
      <fieldset disabled={!canManage} className="space-y-4">
        <PillInput label="Nama apotek" required maxLength={120} {...form.field("pharmacyName")} />
        <Textarea label="Alamat" maxLength={300} textareaClassName="min-h-[72px]" {...form.field("address")} />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <PillInput label="Kota" helper="Tertulis di depan tanggal surat pesanan." maxLength={80} {...form.field("city")} />
          <PillInput label="Telepon" type="tel" maxLength={40} {...form.field("phone")} />
          <PillInput label="Nomor SIA" maxLength={80} inputClassName="font-mono" {...form.field("siaNo")} />
          <PillInput label="Apoteker penanggung jawab" maxLength={120} {...form.field("pharmacistName")} />
          <PillInput label="Nomor SIPA" maxLength={80} inputClassName="font-mono" {...form.field("sipaNo")} />
        </div>
        <Textarea label="Kalimat penutup struk" maxLength={300} textareaClassName="min-h-[72px]" {...form.field("receiptFooter")} />
        <SelectInput
          label="Lebar kertas struk"
          className="sm:max-w-[240px]"
          options={[
            { value: "58", label: "58 mm" },
            { value: "80", label: "80 mm" },
          ]}
          {...form.field("receiptPaperWidth")}
        />
      </fieldset>
      {canManage && (
        <Button type="submit" write loading={form.pending}>
          Simpan profil
        </Button>
      )}
    </form>
  );
}

function FeeForm({ amount, onSaved }) {
  const canManage = useCan()("settings.consultation_fee.manage");
  const form = useForm({ amount });

  async function save(event) {
    event.preventDefault();
    const result = await form.submit((values) => setConsultationFee(values.amount ?? 0));
    if (!result?.ok) return;
    notify("Biaya konsultasi disimpan.");
    onSaved();
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <Section title="Biaya konsultasi">
        <p className="text-[13px] text-[#5C5C60] leading-relaxed">
          Dipakai untuk resep yang dibuat setelah ini, dan ditagih sekali pada penyerahan pertama. Resep lama tidak berubah.
        </p>
        {canManage ? (
          <>
            <FormError error={form.error} />
            <MoneyInput label="Tarif per resep" value={form.values.amount} onChange={(value) => form.set("amount", value)} error={form.field("amount").error} />
          </>
        ) : (
          <output className="block font-mono text-[22px] font-medium">{formatRupiah(amount)}</output>
        )}
      </Section>
      {canManage && (
        <Button type="submit" write loading={form.pending}>
          Simpan tarif
        </Button>
      )}
    </form>
  );
}
