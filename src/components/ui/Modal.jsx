import React, { useEffect } from "react";
import { X } from "lucide-react";
import { cn } from "../../utils/format";

/**
 * Reusable Modal & Right Drawer (SlideOver) per COMPONENT_SPECS.md
 */
export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  maxWidth = "max-w-lg",
  className = "",
}) {
  useEffect(() => {
    if (!open) return;
    function onKey(e) {
      if (e.key === "Escape") onClose?.();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/25 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className={cn(
          "w-full bg-white rounded-[24px] shadow-[0_12px_32px_rgba(0,0,0,0.08)] flex flex-col max-h-[88vh] overflow-hidden",
          maxWidth,
          className
        )}
      >
        <div className="flex items-start justify-between gap-4 px-6 pt-6 pb-4 border-b border-[#EFEFEF] shrink-0">
          <div className="min-w-0">
            <h2 className="text-[17px] font-semibold text-[#141416] leading-snug">{title}</h2>
            {subtitle && <p className="text-[12.5px] text-[#8E8E93] mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-[#F1F1F1] hover:bg-[#E5E5E5] text-[#5C5C60] hover:text-[#141416] flex items-center justify-center transition-colors shrink-0 cursor-pointer"
            aria-label="Tutup"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer && (
          <div className="px-6 py-4 border-t border-[#EFEFEF] bg-[#F9F9F9]/70 flex items-center justify-end gap-2.5 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  widthClass = "max-w-[500px]",
  className = "",
}) {
  useEffect(() => {
    if (!open) return;
    function onKey(e) {
      if (e.key === "Escape") onClose?.();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end p-3 bg-black/25 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className={cn(
          "w-full h-full bg-white rounded-[24px] shadow-[0_12px_32px_rgba(0,0,0,0.08)] flex flex-col overflow-hidden",
          widthClass,
          className
        )}
      >
        <div className="flex items-start justify-between gap-4 px-6 pt-6 pb-4 border-b border-[#EFEFEF] shrink-0">
          <div className="min-w-0">
            <h2 className="text-[17px] font-semibold text-[#141416] leading-snug">{title}</h2>
            {subtitle && <p className="text-[12.5px] text-[#8E8E93] mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-[#F1F1F1] hover:bg-[#E5E5E5] text-[#5C5C60] hover:text-[#141416] flex items-center justify-center transition-colors shrink-0 cursor-pointer"
            aria-label="Tutup"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer && (
          <div className="px-6 py-4 border-t border-[#EFEFEF] bg-[#F9F9F9]/70 flex items-center justify-end gap-2.5 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
