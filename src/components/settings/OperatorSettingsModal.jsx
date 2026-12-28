import React, { useEffect, useState } from "react";
import {
  User,
  RefreshCw,
  RotateCcw,
  Server,
  HardDrive,
  Laptop,
  Check,
  AlertTriangle,
  Building2,
  Phone,
  FileBadge2,
} from "lucide-react";
import {
  Button,
  Drawer,
  PillInput,
  SegmentedControl,
  StatusBadge,
  TactileListCard,
  Textarea,
} from "../ui";
import logoImg from "../../assets/images/logo.jpg";
import {
  APP_CONFIG,
  DEFAULT_PHARMACY_PROFILE,
  STORAGE_KEY,
  getPharmacyProfile,
  updatePharmacyProfile,
} from "../../services";
import { detectPlatform } from "../../utils/platform";
import { getInitials } from "../layout/AppShell";

const PRESET_OPERATORS = ["Apt. Rina", "Apt. Raka", "Petugas Jaga"];

const DRIVER_DETAILS = {
  MOCK: {
    label: "Mode Mock Lokal",
    tone: "warning",
    icon: HardDrive,
    description:
      "Data disimpan di penyimpanan lokal browser (localStorage). Cocok untuk pengembangan & simulasi frontend.",
  },
  HTTP: {
    label: "Backend REST Terpusat",
    tone: "success",
    icon: Server,
    description:
      "Terhubung ke server bersama agar Desktop & Mobile berbagi data resep yang sama secara real-time.",
  },
  TAURI: {
    label: "Backend Lokal Tauri",
    tone: "neutral",
    icon: Laptop,
    description: "Menggunakan perintah lokal Rust melalui Tauri IPC invoke().",
  },
};

export function OperatorSettingsModal({
  open,
  onClose,
  initialTab = "operator", // "operator" | "pharmacy"
  operatorName,
  onSaveOperator,
  onPharmacyProfileUpdated,
  onSync,
  isSyncing = false,
  onResetSimulation,
}) {
  const [tab, setTab] = useState(initialTab);
  const [draftName, setDraftName] = useState(operatorName || "");
  const [error, setError] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);

  // Pharmacy profile state (Kop Kopi Resep)
  const [profile, setProfile] = useState(DEFAULT_PHARMACY_PROFILE);
  const [profileError, setProfileError] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab || "operator");
    setDraftName(operatorName || "");
    setError("");
    setProfileError("");
    setConfirmReset(false);

    let cancelled = false;
    getPharmacyProfile().then((res) => {
      if (!cancelled && res.ok) setProfile(res.data);
    });
    return () => {
      cancelled = true;
    };
  }, [open, initialTab, operatorName]);

  const driver = String(APP_CONFIG.DATA_DRIVER || "MOCK").toUpperCase();
  const driverMeta = DRIVER_DETAILS[driver] || DRIVER_DETAILS.MOCK;
  const DriverIcon = driverMeta.icon;
  const platform = detectPlatform();
  const isMock = driver === "MOCK";

  function handleSaveOperator(e) {
    e?.preventDefault?.();
    const cleaned = draftName.trim();
    if (cleaned.length < 2) {
      setError("Nama petugas wajib diisi minimal 2 karakter.");
      return;
    }
    setError("");
    onSaveOperator?.(cleaned);
    onClose?.();
  }

  async function handleSaveProfile(e) {
    e?.preventDefault?.();
    if (!String(profile.pharmacy_name || "").trim()) {
      setProfileError("Nama apotek wajib diisi.");
      return;
    }
    setProfileError("");
    setSavingProfile(true);
    const res = await updatePharmacyProfile(profile);
    setSavingProfile(false);

    if (!res.ok) {
      setProfileError(res.error || "Gagal menyimpan profil apotek.");
      return;
    }

    setProfile(res.data);
    onPharmacyProfileUpdated?.(res.data);
    onClose?.();
  }

  function updateField(field, value) {
    setProfile((prev) => ({ ...prev, [field]: value }));
    if (profileError) setProfileError("");
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Pengaturan"
      subtitle="Identitas petugas, profil kop apotek, dan status koneksi"
      widthClass="md:max-w-[460px]"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={savingProfile}>
            Tutup
          </Button>
          {tab === "operator" ? (
            <Button variant="primary" onClick={handleSaveOperator}>
              <Check className="w-4 h-4" strokeWidth={2} />
              Simpan Petugas
            </Button>
          ) : (
            <Button
              variant="primary"
              loading={savingProfile}
              onClick={handleSaveProfile}
            >
              <Check className="w-4 h-4" strokeWidth={2} />
              Simpan Profil Apotek
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-5">
        <SegmentedControl
          fullWidth
          value={tab}
          onChange={setTab}
          options={[
            { value: "operator", label: "Petugas & Koneksi" },
            { value: "pharmacy", label: "Profil Apotek" },
          ]}
        />

        {tab === "operator" ? (
          <div className="space-y-6">
            {/* 1. Profil Petugas Aktif */}
            <form onSubmit={handleSaveOperator} className="space-y-4">
              <div className="text-[11.5px] font-medium text-[#8E8E93] uppercase tracking-wider px-0.5">
                Petugas Aktif
              </div>

              <div className="flex items-center gap-3.5 p-3.5 rounded-[20px] bg-[#F9F9F9] border border-[#EFEFEF]">
                <div className="w-12 h-12 rounded-full bg-[#18181A] text-white flex items-center justify-center text-[15px] font-semibold tracking-wide shrink-0">
                  {getInitials(draftName || operatorName)}
                </div>
                <div className="min-w-0">
                  <div className="text-[14.5px] font-semibold text-[#141416] truncate">
                    {draftName.trim() || operatorName || "Petugas Apotek"}
                  </div>
                  <div className="text-[12px] text-[#8E8E93] leading-snug">
                    Otomatis tercatat di setiap pengambilan &amp; void
                  </div>
                </div>
              </div>

              <PillInput
                label="Nama Petugas"
                leftIcon={User}
                value={draftName}
                onChange={(e) => {
                  setDraftName(e.target.value);
                  if (error) setError("");
                }}
                placeholder="Contoh: Apt. Rina"
                error={error}
              />

              <div className="flex flex-wrap items-center gap-1.5 px-0.5">
                <span className="text-[11.5px] text-[#8E8E93] mr-1">Pilihan cepat:</span>
                {PRESET_OPERATORS.map((preset) => {
                  const active = draftName.trim() === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        setDraftName(preset);
                        if (error) setError("");
                      }}
                      className={
                        active
                          ? "tap-clean min-h-[44px] md:min-h-0 px-3.5 md:px-3 md:py-1.5 rounded-full bg-[#18181A] text-white text-xs font-medium cursor-pointer"
                          : "tap-clean min-h-[44px] md:min-h-0 px-3.5 md:px-3 md:py-1.5 rounded-full bg-[#F1F1F1] hover:bg-[#E8E8E8] text-[#5C5C60] text-xs font-medium cursor-pointer transition-colors"
                      }
                    >
                      {preset}
                    </button>
                  );
                })}
              </div>
            </form>

            {/* 2. Mode Koneksi & Sinkronisasi */}
            <div className="space-y-3">
              <div className="flex items-center justify-between px-0.5">
                <span className="text-[11.5px] font-medium text-[#8E8E93] uppercase tracking-wider">
                  Mode Koneksi &amp; Sync
                </span>
                <StatusBadge tone={driverMeta.tone}>{driver}</StatusBadge>
              </div>

              <TactileListCard>
                <div className="p-4 flex items-start gap-3">
                  <div className="w-9 h-9 rounded-full bg-[#F5F5F5] text-[#141416] flex items-center justify-center shrink-0">
                    <DriverIcon className="w-4 h-4" strokeWidth={1.8} />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="text-[13.5px] font-semibold text-[#141416]">
                      {driverMeta.label}
                    </div>
                    <p className="text-[12px] text-[#5C5C60] leading-relaxed">
                      {driverMeta.description}
                    </p>
                  </div>
                </div>

                <div className="px-4 py-3 flex items-center justify-between gap-3 text-[12.5px]">
                  <span className="text-[#8E8E93] shrink-0">Server URL</span>
                  <span className="font-mono text-[11.5px] text-[#141416] truncate">
                    {APP_CONFIG.API_BASE_URL}
                  </span>
                </div>

                <div className="px-4 py-3 flex items-center justify-between gap-3 text-[12.5px]">
                  <span className="text-[#8E8E93]">Zona Waktu</span>
                  <span className="font-mono text-[11.5px] text-[#141416]">
                    {APP_CONFIG.TIMEZONE} (WIB)
                  </span>
                </div>

                <div className="px-4 py-3 flex items-center justify-between gap-3 text-[12.5px]">
                  <span className="text-[#8E8E93]">Platform</span>
                  <span className="font-mono text-[11.5px] text-[#141416]">
                    {platform}
                  </span>
                </div>
              </TactileListCard>

              <Button
                variant="soft"
                className="w-full"
                loading={isSyncing}
                onClick={() => onSync?.()}
              >
                <RefreshCw className="w-4 h-4" strokeWidth={1.8} />
                Refresh &amp; Sinkronkan Data
              </Button>
            </div>

            {/* 3. Reset Data Simulasi (khusus mode MOCK) */}
            {isMock && (
              <div className="space-y-3 pt-2 border-t border-[#EFEFEF]">
                <div className="text-[11.5px] font-medium text-[#8E8E93] uppercase tracking-wider px-0.5">
                  Data Simulasi (Mock)
                </div>

                {!confirmReset ? (
                  <div className="p-4 rounded-[20px] bg-[#F9F9F9] border border-[#EFEFEF] space-y-3">
                    <p className="text-[12.5px] text-[#5C5C60] leading-relaxed">
                      Kembalikan{" "}
                      <span className="font-mono text-[#141416]">{STORAGE_KEY}</span> ke
                      seed awal (pasien, obat, faktur, resep &amp; histori) untuk menguji
                      ulang seluruh skenario.
                    </p>
                    <Button
                      variant="danger"
                      size="sm"
                      className="w-full"
                      onClick={() => setConfirmReset(true)}
                    >
                      <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.8} />
                      Reset Data Simulasi
                    </Button>
                  </div>
                ) : (
                  <div className="p-4 rounded-[20px] bg-[#FEECEC] border border-[#B91C1C]/20 space-y-3">
                    <div className="flex items-start gap-2.5 text-[#B91C1C]">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={2} />
                      <p className="text-[12.5px] leading-relaxed font-medium">
                        Yakin ingin menghapus seluruh perubahan uji di browser dan memuat
                        ulang seed awal v2.1?
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        className="flex-1"
                        onClick={() => setConfirmReset(false)}
                      >
                        Batal
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        className="flex-1 bg-[#B91C1C] text-white hover:bg-[#991B1B]"
                        onClick={() => {
                          setConfirmReset(false);
                          onResetSimulation?.();
                          onClose?.();
                        }}
                      >
                        Ya, Reset
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={handleSaveProfile} className="space-y-4">
            {/* Live Kop Surat Preview */}
            <div className="rounded-[20px] bg-[#F9F9F9] border border-[#EFEFEF] p-4 text-center space-y-1">
              <div className="text-[10.5px] font-medium text-[#8E8E93] uppercase tracking-wider">
                Preview Kop Kopi Resep
              </div>
              <div className="pt-1.5 flex justify-center">
                <img
                  src={logoImg}
                  alt="Logo Mandala Medika"
                  className="w-10 h-10 rounded-full object-contain bg-white"
                  draggable={false}
                />
              </div>
              <div className="text-[15px] font-semibold text-[#141416] uppercase tracking-wide pt-0.5">
                {profile.pharmacy_name || "MANDALA MEDIKA"}
              </div>
              {profile.address && (
                <div className="text-[12px] text-[#5C5C60]">{profile.address}</div>
              )}
              <div className="font-mono text-[11px] text-[#8E8E93] flex flex-wrap justify-center gap-x-2">
                {profile.phone && <span>Telp. {profile.phone}</span>}
                {profile.sia_no && <span>· {profile.sia_no}</span>}
              </div>
              {(profile.pharmacist_name || profile.sipa_no) && (
                <div className="pt-1.5 mt-1.5 border-t border-[#EFEFEF] text-[11.5px] text-[#5C5C60]">
                  <span className="font-medium text-[#141416]">
                    {profile.pharmacist_name || "-"}
                  </span>
                  {profile.sipa_no && (
                    <span className="font-mono text-[11px] text-[#8E8E93] ml-1.5">
                      ({profile.sipa_no})
                    </span>
                  )}
                </div>
              )}
            </div>

            {profileError && (
              <div
                role="alert"
                className="rounded-[14px] bg-[#FEECEC] border border-[#B91C1C]/20 px-3.5 py-2.5 text-[12.5px] text-[#B91C1C] font-medium"
              >
                {profileError}
              </div>
            )}

            <PillInput
              label="Nama Apotek *"
              leftIcon={Building2}
              value={profile.pharmacy_name}
              onChange={(e) => updateField("pharmacy_name", e.target.value)}
              placeholder="Contoh: Mandala Medika"
            />

            <Textarea
              label="Alamat Apotek"
              value={profile.address}
              onChange={(e) => updateField("address", e.target.value)}
              placeholder="Jl. Diponegoro No. 48, Bandung"
              textareaClassName="min-h-[72px]"
            />

            <PillInput
              label="No. Telepon"
              leftIcon={Phone}
              value={profile.phone}
              onChange={(e) => updateField("phone", e.target.value)}
              placeholder="(022) 555-0194"
              inputClassName="font-mono md:text-[13px]"
            />

            <PillInput
              label="No. SIA"
              leftIcon={FileBadge2}
              value={profile.sia_no}
              onChange={(e) => updateField("sia_no", e.target.value)}
              placeholder="SIA 442/0182/DINKES/2026"
              inputClassName="font-mono md:text-[13px]"
            />

            <PillInput
              label="Nama Apoteker"
              leftIcon={User}
              value={profile.pharmacist_name}
              onChange={(e) => updateField("pharmacist_name", e.target.value)}
              placeholder="Apt. Rina Kusuma, S.Farm."
            />

            <PillInput
              label="No. SIPA"
              leftIcon={FileBadge2}
              value={profile.sipa_no}
              onChange={(e) => updateField("sipa_no", e.target.value)}
              placeholder="SIPA 19910514/2026/0419"
              inputClassName="font-mono md:text-[13px]"
            />
          </form>
        )}
      </div>
    </Drawer>
  );
}
