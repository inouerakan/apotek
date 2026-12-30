import React, { useEffect, useId, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ArrowLeft, Clock, Download, Ellipsis, LogOut, Plus, RefreshCw, RotateCcw, Search, Settings, WifiOff } from "lucide-react";
import logoImg from "../../assets/images/logo.jpg";
import { useCan, useConnection, useSession } from "../../hooks/useApp";
import { pagesFor } from "../../routes";
import { IS_MOCK } from "../../services/config";
import { connection } from "../../services/connection";
import { exportBus } from "../../services/exportBus";
import { refreshBus } from "../../services/refreshBus";
import { formatHeaderClock, formatTimeWIB } from "../../utils/dates";
import { cn } from "../../utils/format";
import { EXPORT_TYPES, roleNames } from "../../utils/labels";
import { TACTILE_SPRING } from "../../utils/motion";
import { navigate } from "../../utils/router";
import { Notice } from "../common";
import { ExportDialog } from "../reports/ExportButton";
import { Button, Modal, Popover, TooltipButton } from "../ui";

const MOBILE_TABS = 4;

export function initialsOf(name = "") {
  const parts = name.replace(/^(apt|dr|drg)\.?\s+/i, "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts.at(-1)[0]}`.toUpperCase();
}

function BrandLogo({ className = "w-8 h-8" }) {
  return (
    <img
      src={logoImg}
      alt=""
      width="36"
      height="36"
      draggable={false}
      className={cn("rounded-full bg-white object-contain shrink-0 shadow-[0_1px_2px_rgba(0,0,0,0.06)]", className)}
    />
  );
}

/** Pil hitam menu aktif yang bergeser dari menu ke menu. */
function ActivePill({ layoutId }) {
  return useReducedMotion() ? (
    <span className="absolute inset-0 rounded-full bg-[#18181A]" />
  ) : (
    <motion.span
      layoutId={layoutId}
      transition={TACTILE_SPRING}
      style={{ willChange: "transform" }}
      className="absolute inset-0 rounded-full bg-[#18181A] shadow-[0_2px_6px_rgba(0,0,0,0.08)]"
    />
  );
}

function useClock() {
  const [clock, setClock] = useState(() => formatHeaderClock());
  useEffect(() => {
    const timer = setInterval(() => setClock(formatHeaderClock()), 15_000);
    return () => clearInterval(timer);
  }, []);
  return clock;
}

const connectionLabel = (online) => (IS_MOCK ? "Demo" : online ? "Tersambung" : "Terputus");
const connectionDot = (online) => (IS_MOCK ? "bg-[#E07028]" : online ? "bg-[#166534]" : "bg-[#B91C1C]");

function ConnectionPill() {
  const { online } = useConnection();
  return (
    <button
      type="button"
      onClick={online ? refreshBus.emit : connection.probeNow}
      aria-label={`${connectionLabel(online)}. Tekan untuk ${online ? "memuat ulang data" : "mencoba menyambung"}`}
      className="tap-clean h-11 w-11 md:h-9 md:w-auto md:px-3 justify-center rounded-full bg-white hover:bg-[#F8F8F8] shadow-[0_1px_2px_rgba(0,0,0,0.03)] inline-flex items-center gap-1.5 text-[12px] font-medium text-[#5C5C60] transition-colors"
    >
      <span className={cn("w-2 h-2 rounded-full", connectionDot(online))} />
      <span className="hidden lg:inline">{connectionLabel(online)}</span>
    </button>
  );
}

/** Selama terputus aplikasi hanya bisa membaca data yang sudah pernah dimuat. */
function ConnectionBanner() {
  const { online, since } = useConnection();
  if (online) return null;
  return (
    <Notice tone="warning" icon={WifiOff} title="Server tidak terjangkau, mode baca saja" className="mb-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <span>
          Terputus sejak {formatTimeWIB(since)}. Yang tampil adalah data terakhir; perubahan dan transaksi tidak bisa
          disimpan sampai tersambung lagi.
        </span>
        <Button variant="secondary" size="sm" onClick={connection.probeNow}>
          Coba sekarang
        </Button>
      </div>
    </Notice>
  );
}

const menuItemClass =
  "tap-clean w-full min-h-11 rounded-[12px] px-2.5 text-left text-[13px] font-medium text-white/90 hover:text-white hover:bg-white/10 flex items-center gap-2.5 transition-colors";

export function AppShell({ page, lockViewport = false, hideMobileHeader = false, onSignOut, onResetDemo, children }) {
  const { user } = useSession();
  const allow = useCan();
  const clock = useClock();
  const desktopNavId = useId();
  const mobileNavId = useId();
  const [accountOpen, setAccountOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [exportConfig, setExportConfig] = useState(() => exportBus.get());
  const [exportOpen, setExportOpen] = useState(false);

  useEffect(() => exportBus.subscribe(() => setExportConfig(exportBus.get())), []);

  const exportChoices =
    exportConfig && allow("reports.export")
      ? exportConfig.choices.filter(({ type }) => allow(EXPORT_TYPES[type].permission))
      : [];

  const pages = pagesFor(user);
  const current = pages.find((item) => item.id === page) ?? pages[0];
  const fitsAll = pages.length <= MOBILE_TABS + 1;
  const tabs = fitsAll ? pages : pages.slice(0, MOBILE_TABS);
  const overflow = fitsAll ? [] : pages.slice(MOBILE_TABS);
  const canPrescribe = allow("prescriptions.create");

  const go = (id) => {
    setAccountOpen(false);
    setMoreOpen(false);
    navigate(id);
  };
  const focusSearch = () => {
    const input = document.querySelector("[data-page-search]");
    if (input) input.focus();
    else navigate("resep");
  };

  return (
    <div
      className={cn(
        "min-h-screen overflow-x-clip bg-[#F0F0F0] text-[#141416]",
        lockViewport && "md:h-dvh md:overflow-hidden md:flex md:flex-col"
      )}
    >
      <header className="hidden md:block fixed top-0 left-0 right-0 z-30 bg-[#F0F0F0]/96 border-b border-[#E3E3E3]/70">
        <div className="w-full max-w-[1440px] mx-auto h-16 px-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 lg:gap-7 min-w-0 pl-1">
            <button
              type="button"
              onClick={() => go(pages[0].id)}
              aria-label="Mandala Medika, ke halaman utama"
              className="tap-clean flex items-center gap-2.5 shrink-0 rounded-full"
            >
              <BrandLogo />
              <span className="hidden lg:inline text-[17px] font-semibold tracking-[-0.02em] whitespace-nowrap">Mandala Medika</span>
            </button>
            <nav aria-label="Navigasi utama" className="flex items-center gap-2 py-1">
              {pages.map((item) =>
                item.id === current.id ? (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => go(item.id)}
                    aria-current="page"
                    className="tap-clean relative h-10 px-4 rounded-full inline-flex items-center justify-center text-white shrink-0"
                  >
                    <ActivePill layoutId={`${desktopNavId}-pill`} />
                    <span className="relative z-10 inline-flex items-center gap-2">
                      <item.icon className="w-[18px] h-[18px]" strokeWidth={1.75} aria-hidden="true" />
                      <span className="text-[13.5px] font-medium whitespace-nowrap">{item.label}</span>
                    </span>
                  </button>
                ) : (
                  <TooltipButton key={item.id} icon={item.icon} label={item.label} placement="bottom" onClick={() => go(item.id)} />
                )
              )}
            </nav>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="hidden xl:flex items-center gap-1.5 text-[12.5px] text-[#5C5C60] font-mono tabular-nums">
              <Clock className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>{clock} WIB</span>
            </div>
            <ConnectionPill />
            <Popover
              open={accountOpen}
              onOpenChange={setAccountOpen}
              surface="dark"
              panelWidth={236}
              gap={10}
              trigger={
                <button
                  type="button"
                  onClick={() => setAccountOpen((open) => !open)}
                  aria-haspopup="menu"
                  aria-expanded={accountOpen}
                  aria-label={`${initialsOf(user.display_name)}, menu akun ${user.display_name}`}
                  className="tap-clean w-10 h-10 rounded-full bg-[#18181A] hover:bg-black text-white flex items-center justify-center text-[12px] font-semibold tracking-wide select-none transition-colors"
                >
                  {initialsOf(user.display_name)}
                </button>
              }
            >
              <div className="px-2.5 pt-1.5 pb-2 mb-1 border-b border-white/10 text-white">
                <div className="text-[13.5px] font-semibold leading-snug truncate">{user.display_name}</div>
                <div className="text-[12px] text-white/70 truncate">{roleNames(user.roles)}</div>
              </div>
              <button type="button" role="menuitem" onClick={() => go("pengaturan")} className={menuItemClass}>
                <Settings className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
                Akun dan pengaturan
              </button>
              {IS_MOCK && (
                <button type="button" role="menuitem" onClick={onResetDemo} className={menuItemClass}>
                  <RotateCcw className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
                  Kembalikan data demo
                </button>
              )}
              <button type="button" role="menuitem" onClick={onSignOut} className={menuItemClass}>
                <LogOut className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
                Keluar
              </button>
            </Popover>
          </div>
        </div>
      </header>

      {!hideMobileHeader && (
        <header className="md:hidden sticky top-0 z-30 bg-[#F0F0F0]/96 border-b border-[#E3E3E3]/70 pt-safe px-4 pb-2.5">
          <div className="flex items-center justify-between gap-3 min-h-[44px]">
            <div className="flex items-center gap-2.5 min-w-0">
              <BrandLogo className="w-9 h-9" />
              <div className="min-w-0">
                <div className="text-[16px] font-semibold tracking-[-0.02em] leading-tight truncate">{current.label}</div>
                <div className="text-[12px] text-[#5C5C60] leading-tight truncate">{user.display_name}</div>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <ConnectionPill />
              {canPrescribe && current.id === "resep" && (
                <Button variant="icon-primary" write aria-label="Resep baru" onClick={() => navigate("resep/baru")}>
                  <Plus className="w-5 h-5" strokeWidth={2} aria-hidden="true" />
                </Button>
              )}
            </div>
          </div>
        </header>
      )}

      <div className="hidden lg:flex fixed inset-0 z-20 pointer-events-none items-center">
        <div className="w-full max-w-[1440px] mx-auto px-5">
          <aside aria-label="Aksi cepat" className="pointer-events-auto flex flex-col items-center gap-2.5 w-12">
            <TooltipButton icon={Search} label="Cari ( / )" onClick={focusSearch} />
            {canPrescribe && <TooltipButton icon={Plus} label="Resep baru" onClick={() => navigate("resep/baru")} />}
            <TooltipButton icon={RefreshCw} label="Muat ulang data" onClick={refreshBus.emit} />
            {exportChoices.length > 0 && (
              <TooltipButton icon={Download} label="Ekspor data" onClick={() => setExportOpen(true)} />
            )}
          </aside>
        </div>
      </div>
      {exportOpen && exportChoices.length > 0 && (
        <ExportDialog choices={exportChoices} period={exportConfig.period} onClose={() => setExportOpen(false)} />
      )}

      <div
        className={cn(
          "w-full max-w-[1440px] mx-auto px-4 md:px-5 pt-4 md:pt-[84px] pb-safe-nav",
          lockViewport ? "md:flex-1 md:min-h-0 md:flex md:flex-col md:pb-5" : "md:pb-8"
        )}
      >
        <main className={cn("min-w-0 lg:pl-[68px]", lockViewport && "md:flex-1 md:min-h-0 md:flex md:flex-col")}>
          <ConnectionBanner />
          {children}
        </main>
      </div>

      <div className="md:hidden typing:invisible typing-steady fixed bottom-0 left-0 right-0 z-30 pointer-events-none flex justify-center px-2.5 pb-safe">
        <nav
          aria-label="Navigasi utama"
          style={{ gridTemplateColumns: `repeat(${tabs.length + (overflow.length ? 1 : 0)}, minmax(0, 1fr))` }}
          className="pointer-events-auto w-full max-w-[410px] bg-white border border-[#EFEFEF] rounded-full shadow-[0_8px_24px_rgba(0,0,0,0.09)] p-1 grid items-center gap-0.5"
        >
          {[...tabs, ...(overflow.length ? [{ id: "lainnya", label: "Lainnya", icon: Ellipsis }] : [])].map((item) => {
            const isMore = item.id === "lainnya";
            const isActive = isMore ? overflow.some((entry) => entry.id === current.id) : item.id === current.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => (isMore ? setMoreOpen(true) : go(item.id))}
                aria-current={isActive ? "page" : undefined}
                aria-haspopup={isMore ? "dialog" : undefined}
                className={cn(
                  "tap-clean relative min-h-[48px] px-1 rounded-full flex items-center justify-center transition-colors min-w-0",
                  isActive ? "text-white" : "text-[#5C5C60]"
                )}
              >
                {isActive && <ActivePill layoutId={`${mobileNavId}-pill`} />}
                <span className="relative z-10 flex flex-col items-center justify-center gap-1 min-w-0 max-w-full">
                  <item.icon className="w-[17px] h-[17px] shrink-0" strokeWidth={1.85} aria-hidden="true" />
                  <span className="text-[10.5px] font-medium leading-none truncate max-w-full">{item.label}</span>
                </span>
              </button>
            );
          })}
        </nav>
      </div>

      <Modal open={moreOpen} onClose={() => setMoreOpen(false)} title={user.display_name} subtitle={roleNames(user.roles)}>
        <ul className="space-y-1.5">
          {overflow.map((item) => (
            <li key={item.id}>
              <Button variant={item.id === current.id ? "primary" : "soft"} className="w-full justify-start gap-3" onClick={() => go(item.id)}>
                <item.icon className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
                {item.label}
              </Button>
            </li>
          ))}
          <li className="pt-3 mt-3 border-t border-[#EFEFEF]">
            <Button variant="ghost" className="w-full justify-start gap-3" onClick={onSignOut}>
              <LogOut className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
              Keluar
            </Button>
          </li>
        </ul>
      </Modal>
    </div>
  );
}

/** Kepala halaman detail di ponsel, menggantikan kepala bawaan (`hideMobileHeader`). */
export function MobileDetailHeader({ title, subtitle, onBack, children }) {
  return (
    <header className="md:hidden sticky top-0 z-30 -mx-4 -mt-4 mb-4 bg-[#F0F0F0]/96 border-b border-[#E3E3E3]/70 pt-safe px-4 pb-2.5">
      <div className="flex items-center justify-between gap-2 min-h-[44px]">
        <div className="flex items-center gap-2 min-w-0">
          <Button variant="icon" onClick={onBack} aria-label="Kembali ke daftar">
            <ArrowLeft className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
          </Button>
          <div className="min-w-0">
            <div className="text-[14.5px] font-semibold truncate leading-tight">{title}</div>
            {subtitle && <div className="font-mono text-[11px] text-[#5C5C60] truncate leading-tight">{subtitle}</div>}
          </div>
        </div>
        {children}
      </div>
    </header>
  );
}
