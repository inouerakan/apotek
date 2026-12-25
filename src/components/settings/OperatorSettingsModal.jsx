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
} from "lucide-react";
import {
  Button,
  Drawer,
  PillInput,
  StatusBadge,
  TactileListCard,
} from "../ui";
import { APP_CONFIG, STORAGE_KEY } from "../../services";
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
  operatorName,
  onSaveOperator,
  onSync,
  isSyncing = false,
  onResetSimulation,
}) {
  const [draftName, setDraftName] = useState(operatorName || "");
  const [error, setError] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    if (open) {
      setDraftName(operatorName || "");
      setError("");
      setConfirmReset(false);
    }
  }, [open, operatorName]);

  const driver = String(APP_CONFIG.DATA_DRIVER || "MOCK").toUpperCase();
  const driverMeta = DRIVER_DETAILS[driver] || DRIVER_DETAILS.MOCK;
  const DriverIcon = driverMeta.icon;
  const platform = detectPlatform();
  const isMock = driver === "MOCK";

  function handleSave(e) {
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

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Pengaturan Petugas & Koneksi"
      subtitle="Identitas operator aktif, status backend, dan data simulasi"
      widthClass="md:max-w-[440px]"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Tutup
          </Button>
          <Button variant="primary" onClick={handleSave}>
            <Check className="w-4 h-4" strokeWidth={2} />
            Simpan Petugas
          </Button>
        </>
      }
    >
      <div className="space-y-6">
        {/* 1. Profil Petugas Aktif */}
        <form onSubmit={handleSave} className="space-y-4">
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
                  Kembalikan <span className="font-mono text-[#141416]">{STORAGE_KEY}</span>{" "}
                  ke seed awal (10 resep fiktif &amp; 12 riwayat pengambilan) untuk menguji ulang seluruh skenario.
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
                    Yakin ingin menghapus seluruh perubahan uji di browser dan memuat ulang seed awal v2?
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
    </Drawer>
  );
}
