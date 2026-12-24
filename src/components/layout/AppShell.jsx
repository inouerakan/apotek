import React, { useEffect, useState } from "react";
import {
  LayoutGrid,
  Pill,
  Users,
  ClipboardList,
  ReceiptText,
  Search,
  Bell,
  ClipboardPlus,
  UserPlus,
  RotateCcw,
  Clock,
} from "lucide-react";
import { cn, formatHeaderClock } from "../../utils/format";

export const NAV_ITEMS = [
  { id: "dashboard", label: "Dashboard", icon: LayoutGrid },
  { id: "obat", label: "Obat", icon: Pill },
  { id: "pasien", label: "Pasien", icon: Users },
  { id: "resep", label: "Resep", icon: ClipboardList },
  { id: "histori", label: "Histori", icon: ReceiptText },
];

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

export function AppShell({
  activeRoute = "dashboard",
  onNavigate,
  lowStockCount = 0,
  onQuickSearch,
  onOpenLowStock,
  onQuickRedeem,
  onQuickPatient,
  onResetDemo,
  children,
}) {
  const [clock, setClock] = useState(() => formatHeaderClock(new Date()));

  useEffect(() => {
    const timer = setInterval(() => setClock(formatHeaderClock(new Date())), 30_000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="min-h-screen bg-[#F0F0F0] text-[#141416]">
      {/* Fixed Top Bar — always visible when scrolling */}
      <header className="fixed top-0 left-0 right-0 z-30 bg-[#F0F0F0]/88 backdrop-blur-md border-b border-[#E3E3E3]/50">
        <div className="w-full max-w-[1440px] mx-auto h-16 px-4 md:px-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-6 md:gap-8 min-w-0 pl-1">
            {/* Brand Logo */}
            <button
              type="button"
              onClick={() => onNavigate?.("dashboard")}
              className="flex items-center gap-2.5 shrink-0 cursor-pointer focus:outline-none"
            >
              <ApotekLogoMark />
              <span className="text-[18px] font-semibold tracking-[-0.02em] text-[#141416]">
                Apotek
              </span>
            </button>

            {/* Top Pill Navigation (5 menus) */}
            <nav
              aria-label="Navigasi Utama"
              className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1"
            >
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeRoute === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigate?.(item.id)}
                    title={item.label}
                    aria-current={isActive ? "page" : undefined}
                    className={cn(
                      "transition-all duration-150 inline-flex items-center justify-center shrink-0 cursor-pointer",
                      "focus:outline-none focus-visible:ring-2 focus-visible:ring-[#18181A]/20",
                      isActive
                        ? "h-10 px-4 rounded-full bg-[#18181A] text-white gap-2 shadow-[0_2px_6px_rgba(0,0,0,0.08)]"
                        : "w-10 h-10 rounded-full bg-white text-[#5C5C60] hover:text-[#141416] hover:bg-[#F8F8F8] shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
                    )}
                  >
                    <Icon className="w-[18px] h-[18px]" strokeWidth={1.75} />
                    {isActive && (
                      <span className="text-[13.5px] font-medium whitespace-nowrap">
                        {item.label}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Right Clock + Operator Profile */}
          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden lg:flex items-center gap-1.5 text-[12.5px] text-[#5C5C60] font-mono tabular-nums">
              <Clock className="w-3.5 h-3.5 text-[#8E8E93]" strokeWidth={1.75} />
              <span>{clock}</span>
            </div>
            <div
              className="w-9 h-9 rounded-full bg-[#18181A] text-white flex items-center justify-center text-[12px] font-semibold tracking-wide select-none shadow-[0_1px_3px_rgba(0,0,0,0.1)]"
              title="Operator Apotek (Apt. Raka)"
            >
              AR
            </div>
          </div>
        </div>
      </header>

      {/* Fixed Left Floating Quick Rail — locked strictly to vertical center */}
      <div className="hidden sm:flex fixed inset-0 z-20 pointer-events-none items-center">
        <div className="w-full max-w-[1440px] mx-auto px-4 md:px-5">
          <aside
            aria-label="Aksi Cepat"
            className="pointer-events-auto flex flex-col items-center gap-2.5 w-12"
          >
            <RailButton
              icon={Search}
              title="Pencarian Cepat (Ctrl+K)"
              onClick={onQuickSearch}
            />
            <RailButton
              icon={Bell}
              title="Notifikasi Stok Menipis"
              badge={lowStockCount > 0 ? lowStockCount : undefined}
              onClick={onOpenLowStock}
            />
            <RailButton
              icon={ClipboardPlus}
              title="Catat Penebusan Cepat"
              onClick={onQuickRedeem}
            />
            <RailButton
              icon={UserPlus}
              title="Pasien / Konsultasi Baru"
              onClick={onQuickPatient}
            />
            <div className="w-5 h-px bg-[#E3E3E3] my-1" />
            <RailButton
              icon={RotateCcw}
              title="Reset Data Demo (Mock Store)"
              onClick={onResetDemo}
            />
          </aside>
        </div>
      </div>

      {/* Scrollable Main Canvas */}
      <div className="w-full max-w-[1440px] mx-auto px-4 md:px-5 pt-[84px] pb-8">
        <main className="min-w-0 sm:pl-16 md:pl-[68px]">{children}</main>
      </div>
    </div>
  );
}

function RailButton({ icon: Icon, title, badge, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      className="relative w-10 h-10 rounded-full bg-white text-[#5C5C60] hover:text-[#141416] hover:bg-[#F8F8F8] shadow-[0_1px_2px_rgba(0,0,0,0.03)] flex items-center justify-center transition-all duration-150 cursor-pointer active:scale-95"
    >
      <Icon className="w-[18px] h-[18px]" strokeWidth={1.75} />
      {badge !== undefined && (
        <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#E07028] text-white font-mono text-[10px] font-semibold flex items-center justify-center shadow-[0_1px_4px_rgba(224,112,40,0.4)] tabular-nums">
          {badge > 99 ? "99+" : badge}
        </span>
      )}
    </button>
  );
}
