import React, { useEffect, useId, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  ClipboardList,
  Users,
  Pill,
  ReceiptText,
  LayoutGrid,
  Search,
  Plus,
  RefreshCw,
  Settings,
  Clock,
  User,
  Wifi,
  RotateCcw,
} from "lucide-react";
import { Popover, TooltipButton } from "../ui";
import { TACTILE_SPRING } from "../../utils/motion";
import { cn, formatHeaderClock } from "../../utils/format";

export const NAV_ITEMS = [
  { id: "resep", label: "Resep", icon: ClipboardList },
  { id: "pasien", label: "Pasien", icon: Users },
  { id: "obat", label: "Obat", icon: Pill },
  { id: "histori", label: "Histori", icon: ReceiptText },
  { id: "overview", label: "Overview", icon: LayoutGrid },
];

export function getInitials(name = "") {
  const parts = String(name || "")
    .replace(/^apt\.?\s*/i, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "PT";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

/**
 * Custom minimalist Apotek brand mark using the warm terracotta scale from 01-layout-fullpage.png
 */
function ApotekLogoMark() {
  return (
    <svg width="26" height="26" viewBox="0 0 28 28" fill="none" aria-hidden="true">
      <rect x="2" y="2" width="24" height="24" rx="8" fill="#FFF3EB" />
      <path
        d="M14 7.5C15.1046 7.5 16 8.39543 16 9.5V12H18.5C19.6046 12 20.5 12.8954 20.5 14C20.5 15.1046 19.6046 16 18.5 16H16V18.5C16 19.6046 15.1046 20.5 14 20.5C12.8954 20.5 12 19.6046 12 18.5V16H9.5C8.39543 16 7.5 15.1046 7.5 14C7.5 12.8954 8.39543 12 9.5 12H12V9.5C12 8.39543 12.8954 7.5 14 7.5Z"
        fill="#E07028"
      />
      <circle cx="14" cy="14" r="2" fill="#A85010" />
    </svg>
  );
}

const DRIVER_META = {
  MOCK: { label: "Mock", dot: "bg-[#E07028]", title: "Mode Simulasi Lokal (localStorage)" },
  HTTP: { label: "Server", dot: "bg-[#166534]", title: "Terhubung ke Backend REST Terpusat" },
  TAURI: { label: "Lokal", dot: "bg-[#A3A3A3]", title: "Mode Lokal Tauri (Rust)" },
};

export function AppShell({
  activeRoute = "resep",
  onNavigate,
  operatorName = "Apt. Rina",
  dataDriver = "MOCK",
  isSyncing = false,
  lockViewport = false,
  mobileHeader = null,
  onQuickSearch,
  onQuickNew,
  onSync,
  onOpenSettings,
  onResetDemo,
  children,
}) {
  const prefersReduced = useReducedMotion();
  const desktopNavId = useId();
  const mobileNavId = useId();

  const [clock, setClock] = useState(() => formatHeaderClock(new Date()));
  const [avatarMenuOpen, setAvatarMenuOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => setClock(formatHeaderClock(new Date())), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!avatarMenuOpen) setConfirmReset(false);
  }, [avatarMenuOpen]);

  const activeNav = NAV_ITEMS.find((item) => item.id === activeRoute) || NAV_ITEMS[0];
  const driverKey = String(dataDriver || "MOCK").toUpperCase();
  const driverInfo = DRIVER_META[driverKey] || DRIVER_META.MOCK;
  const initials = getInitials(operatorName);

  function handleAvatarAction(fn) {
    setAvatarMenuOpen(false);
    setConfirmReset(false);
    fn?.();
  }

  return (
    <div
      className={cn(
        "min-h-screen overflow-x-clip bg-[#F0F0F0] text-[#141416]",
        lockViewport && "md:h-dvh md:overflow-hidden md:flex md:flex-col"
      )}
    >
      {/* Desktop & Tablet Fixed Top Bar (md:+) — lightweight translucent surface, zero blur buffer */}
      <header className="hidden md:block fixed top-0 left-0 right-0 z-30 bg-[#F0F0F0]/96 border-b border-[#E3E3E3]/70">
        <div className="w-full max-w-[1440px] mx-auto h-16 px-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-6 lg:gap-8 min-w-0 pl-1">
            {/* Brand Logo */}
            <button
              type="button"
              onClick={() => onNavigate?.("resep")}
              className="tap-clean flex items-center gap-2.5 shrink-0 cursor-pointer focus:outline-none"
            >
              <ApotekLogoMark />
              <span className="text-[18px] font-semibold tracking-[-0.02em] text-[#141416]">
                Apotek
              </span>
            </button>

            {/* Liquid Top Pill Navigation — 3 menu utama v2 */}
            <nav aria-label="Navigasi Utama" className="flex items-center gap-2 py-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeRoute === item.id;

                if (isActive) {
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onNavigate?.(item.id)}
                      aria-label={item.label}
                      aria-current="page"
                      className="tap-clean relative h-10 px-4 rounded-full inline-flex items-center justify-center gap-2 text-white shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#18181A]/20"
                    >
                      {prefersReduced ? (
                        <span className="absolute inset-0 rounded-full bg-[#18181A] shadow-[0_2px_6px_rgba(0,0,0,0.08)]" />
                      ) : (
                        <motion.span
                          layoutId={`${desktopNavId}-nav-pill`}
                          transition={TACTILE_SPRING}
                          style={{ willChange: "transform" }}
                          className="absolute inset-0 rounded-full bg-[#18181A] shadow-[0_2px_6px_rgba(0,0,0,0.08)]"
                        />
                      )}
                      <span className="relative z-10 inline-flex items-center gap-2">
                        <Icon className="w-[18px] h-[18px]" strokeWidth={1.75} />
                        <span className="text-[13.5px] font-medium whitespace-nowrap">
                          {item.label}
                        </span>
                      </span>
                    </button>
                  );
                }

                return (
                  <TooltipButton
                    key={item.id}
                    icon={Icon}
                    label={item.label}
                    placement="bottom"
                    onClick={() => onNavigate?.(item.id)}
                  />
                );
              })}
            </nav>
          </div>

          {/* Right Clock + Connection Pill + Lightweight Avatar Popover */}
          <div className="flex items-center gap-2.5 lg:gap-3 shrink-0">
            <div className="hidden lg:flex items-center gap-1.5 text-[12.5px] text-[#5C5C60] font-mono tabular-nums">
              <Clock className="w-3.5 h-3.5 text-[#8E8E93]" strokeWidth={1.75} />
              <span>{clock} WIB</span>
            </div>

            <button
              type="button"
              onClick={onOpenSettings}
              title={driverInfo.title}
              className="tap-clean h-9 px-3 rounded-full bg-white hover:bg-[#F8F8F8] shadow-[0_1px_2px_rgba(0,0,0,0.03)] inline-flex items-center gap-1.5 text-[12px] font-medium text-[#5C5C60] cursor-pointer transition-colors"
            >
              <span className={cn("w-2 h-2 rounded-full", driverInfo.dot)} />
              <span>{driverInfo.label}</span>
            </button>

            <Popover
              open={avatarMenuOpen}
              onOpenChange={setAvatarMenuOpen}
              surface="dark"
              align="right"
              panelWidth={236}
              gap={10}
              trigger={
                <motion.button
                  type="button"
                  whileTap={prefersReduced ? undefined : { scale: 0.92 }}
                  transition={TACTILE_SPRING}
                  onClick={() => setAvatarMenuOpen((v) => !v)}
                  aria-haspopup="menu"
                  aria-expanded={avatarMenuOpen}
                  aria-label={`Menu Petugas (${operatorName})`}
                  className="tap-clean w-9 h-9 rounded-full bg-[#18181A] hover:bg-black text-white flex items-center justify-center text-[12px] font-semibold tracking-wide select-none shadow-[0_1px_3px_rgba(0,0,0,0.12)] cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#18181A]/25"
                >
                  {initials}
                </motion.button>
              }
            >
              <div className="p-1.5 space-y-1 text-white">
                <div className="px-2.5 pt-1.5 pb-2 border-b border-white/10">
                  <div className="text-[13.5px] font-semibold leading-snug truncate">
                    {operatorName}
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] font-mono text-white/60 mt-0.5">
                    <span className={cn("w-1.5 h-1.5 rounded-full", driverInfo.dot)} />
                    <span>Driver: {driverKey}</span>
                  </div>
                </div>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleAvatarAction(onOpenSettings)}
                  className="tap-clean w-full rounded-[12px] px-2.5 py-2 text-left text-[13px] font-medium text-white/90 hover:text-white hover:bg-white/10 flex items-center gap-2.5 transition-colors cursor-pointer"
                >
                  <User className="w-4 h-4 text-white/70" strokeWidth={1.85} />
                  <span>Profil Petugas</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleAvatarAction(onOpenSettings)}
                  className="tap-clean w-full rounded-[12px] px-2.5 py-2 text-left text-[13px] font-medium text-white/90 hover:text-white hover:bg-white/10 flex items-center gap-2.5 transition-colors cursor-pointer"
                >
                  <Wifi className="w-4 h-4 text-white/70" strokeWidth={1.85} />
                  <span>Status Koneksi</span>
                </button>

                {driverKey === "MOCK" && onResetDemo && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      if (!confirmReset) {
                        setConfirmReset(true);
                        return;
                      }
                      handleAvatarAction(onResetDemo);
                    }}
                    className={cn(
                      "tap-clean w-full rounded-[12px] px-2.5 py-2 text-left text-[13px] font-medium flex items-center gap-2.5 transition-colors cursor-pointer",
                      confirmReset
                        ? "bg-[#B91C1C] text-white hover:bg-[#991B1B]"
                        : "text-[#F8A870] hover:bg-white/10"
                    )}
                  >
                    <RotateCcw className="w-4 h-4" strokeWidth={1.85} />
                    <span>
                      {confirmReset ? "Klik lagi untuk reset" : "Reset Data Simulasi"}
                    </span>
                  </button>
                )}
              </div>
            </Popover>
          </div>
        </div>
      </header>

      {/* Mobile Compact Top Header (< 768px) with Safe-Area Top — lightweight surface */}
      <header className="md:hidden sticky top-0 z-30 bg-[#F0F0F0]/96 border-b border-[#E3E3E3]/70 pt-safe px-4 pb-2.5">
        {mobileHeader ? (
          mobileHeader
        ) : (
          <div className="flex items-center justify-between gap-3 min-h-[44px]">
            <div className="flex items-center gap-2.5 min-w-0">
              <ApotekLogoMark />
              <div className="min-w-0">
                <div className="text-[17px] font-semibold tracking-[-0.02em] text-[#141416] leading-tight truncate">
                  {activeNav.label}
                </div>
                <div className="flex items-center gap-1.5 text-[11px] text-[#8E8E93] font-mono leading-tight">
                  <span className={cn("w-1.5 h-1.5 rounded-full", driverInfo.dot)} />
                  <span>{driverInfo.label}</span>
                  <span>·</span>
                  <span className="truncate max-w-[140px]">{operatorName}</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {onQuickNew && (
                <motion.button
                  type="button"
                  whileTap={prefersReduced ? undefined : { scale: 0.92 }}
                  transition={TACTILE_SPRING}
                  onClick={onQuickNew}
                  aria-label="Resep Baru"
                  className="tap-clean w-11 h-11 rounded-full bg-[#18181A] text-white flex items-center justify-center shadow-[0_2px_8px_rgba(0,0,0,0.12)] cursor-pointer"
                >
                  <Plus className="w-5 h-5" strokeWidth={2} />
                </motion.button>
              )}
              <motion.button
                type="button"
                whileTap={prefersReduced ? undefined : { scale: 0.92 }}
                transition={TACTILE_SPRING}
                onClick={onOpenSettings}
                aria-label="Pengaturan Petugas & Koneksi"
                className="tap-clean w-11 h-11 rounded-full bg-white border border-[#E3E3E3]/70 text-[#141416] flex items-center justify-center text-[12px] font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.04)] cursor-pointer"
              >
                {initials}
              </motion.button>
            </div>
          </div>
        )}
      </header>

      {/* Desktop Slim Left Floating Quick Rail with Lightweight Tooltips (lg:+) */}
      <div className="hidden lg:flex fixed inset-0 z-20 pointer-events-none items-center">
        <div className="w-full max-w-[1440px] mx-auto px-5">
          <aside
            aria-label="Aksi Cepat"
            className="pointer-events-auto flex flex-col items-center gap-2.5 w-12"
          >
            <TooltipButton
              icon={Search}
              label="Cari Pasien (/)"
              placement="right"
              onClick={onQuickSearch}
            />
            <TooltipButton
              icon={Plus}
              label="Resep Baru"
              placement="right"
              onClick={onQuickNew}
            />
            <TooltipButton
              icon={RefreshCw}
              label="Sinkronkan Data"
              placement="right"
              spin={isSyncing}
              onClick={onSync}
            />
            <div className="w-5 h-px bg-[#E3E3E3] my-1" />
            <TooltipButton
              icon={Settings}
              label="Pengaturan & Koneksi"
              placement="right"
              onClick={onOpenSettings}
            />
          </aside>
        </div>
      </div>

      {/* Main Content Canvas */}
      <div
        className={cn(
          "w-full max-w-[1440px] mx-auto px-4 md:px-5 pt-4 md:pt-[84px] pb-safe-nav",
          lockViewport ? "md:flex-1 md:min-h-0 md:flex md:flex-col md:pb-5" : "md:pb-8"
        )}
      >
        <main
          className={cn(
            "min-w-0 lg:pl-[68px]",
            lockViewport && "md:flex-1 md:min-h-0 md:flex md:flex-col"
          )}
        >
          {children}
        </main>
      </div>

      {/* Mobile Liquid Floating Bottom Pill Navigation Bar (< 768px) — 5 tabs safe on 360px–430px */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 z-30 pointer-events-none flex justify-center px-2.5 pb-safe">
        <nav
          aria-label="Navigasi Utama Mobile"
          className="pointer-events-auto w-full max-w-[410px] bg-white/98 border border-[#EFEFEF] rounded-full shadow-[0_8px_24px_rgba(0,0,0,0.09)] p-1 grid grid-cols-5 items-center gap-0.5"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate?.(item.id)}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "tap-clean relative min-h-[48px] px-1 rounded-full flex flex-col items-center justify-center transition-colors duration-150 cursor-pointer min-w-0",
                  isActive
                    ? "text-white"
                    : "text-[#5C5C60] hover:text-[#141416]"
                )}
              >
                {isActive &&
                  (prefersReduced ? (
                    <span className="absolute inset-0 rounded-full bg-[#18181A] shadow-[0_2px_6px_rgba(0,0,0,0.12)]" />
                  ) : (
                    <motion.span
                      layoutId={`${mobileNavId}-bottom-pill`}
                      transition={TACTILE_SPRING}
                      style={{ willChange: "transform" }}
                      className="absolute inset-0 rounded-full bg-[#18181A] shadow-[0_2px_6px_rgba(0,0,0,0.12)]"
                    />
                  ))}
                <span className="relative z-10 flex flex-col items-center justify-center gap-1 min-w-0 max-w-full">
                  <Icon className="w-[17px] h-[17px] shrink-0" strokeWidth={1.85} />
                  <span className="text-[10.5px] font-medium leading-none truncate max-w-full">
                    {item.label}
                  </span>
                </span>
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
