import React, { forwardRef, useId } from "react";
import { Info, Search, X, ChevronsUpDown } from "lucide-react";
import { cn } from "../../utils/format";

function renderLabel(label) {
  if (typeof label !== "string" || !label.includes("(boleh kosong)")) return label;
  const [main, rest] = label.split("(boleh kosong)");
  return (
    <>
      {main}
      <span className="text-[#6B6B70] font-normal">(boleh kosong)</span>
      {rest}
    </>
  );
}

/** Menghubungkan label dan pesan galat ke input-nya; `children` menerima atribut yang harus dipasang di input. */
export function FieldWrapper({ label, info, helper, error, className, id, children }) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const messageId = `${inputId}-pesan`;
  const attributes = {
    id: inputId,
    "aria-invalid": Boolean(error) || undefined,
    "aria-describedby": error || helper ? messageId : undefined,
  };
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {(label || info) && (
        <div className="flex items-center justify-between gap-2 px-0.5">
          {label && (
            <label htmlFor={inputId} className="text-[13px] font-medium text-[#141416] leading-tight">
              {renderLabel(label)}
            </label>
          )}
          {info && (
            <span
              title={info}
              className="text-[#5C5C60] hover:text-[#141416] transition-colors cursor-help"
            >
              <Info className="w-3.5 h-3.5" strokeWidth={1.75} />
            </span>
          )}
        </div>
      )}
      {typeof children === "function" ? children(attributes) : children}
      {(error || helper) && (
        <p
          id={messageId}
          role={error ? "alert" : undefined}
          className={cn(
            "text-[12px] px-1 leading-snug",
            error ? "text-[#B91C1C]" : helper === "Boleh kosong." ? "text-[#6B6B70]" : "text-[#5C5C60]"
          )}
        >
          {error || helper}
        </p>
      )}
    </div>
  );
}

export const PillInput = forwardRef(function PillInput(
  {
    label,
    info,
    helper,
    error,
    leftIcon: LeftIcon,
    prefix,
    rightSlot,
    className = "",
    inputClassName = "",
    ...props
  },
  ref
) {
  return (
    <FieldWrapper label={label} info={info} helper={helper} error={error} className={className} id={props.id}>
      {(field) => (
      <div className="relative flex items-center">
        {LeftIcon && (
          <LeftIcon
            className="w-4 h-4 text-[#8E8E93] absolute left-4 pointer-events-none"
            strokeWidth={1.75}
          />
        )}
        {prefix && (
          <span className="absolute left-4 text-sm text-[#5C5C60] pointer-events-none" aria-hidden="true">
            {prefix}
          </span>
        )}
        <input
          {...field}
          ref={ref}
          className={cn(
            "w-full h-11 rounded-full bg-[#F1F1F1] text-base md:text-sm text-[#141416] placeholder:text-[#8E8E93]",
            "transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-[#18181A]/15 focus:bg-[#EFEFEF]",
            "disabled:opacity-50 disabled:cursor-not-allowed",
            LeftIcon ? "pl-10" : prefix ? "pl-11" : "pl-4",
            rightSlot ? "pr-12" : "pr-4",
            error && "ring-2 ring-[#B91C1C]/30 bg-[#FEECEC]/60",
            inputClassName
          )}
          {...props}
        />
        {rightSlot && (
          <div className="absolute right-2 flex items-center text-[#5C5C60]">
            {rightSlot}
          </div>
        )}
      </div>
      )}
    </FieldWrapper>
  );
});

/**
 * Dedicated search pill input with leading magnifier, clear button, and desktop shortcut hint.
 * Mobile uses 16px text to prevent iOS/WebView auto-zoom.
 */
export const SearchInput = forwardRef(function SearchInput(
  {
    value = "",
    onChange,
    onClear,
    placeholder = "Cari nama pasien, identitas, atau obat...",
    shortcutHint = "/",
    className = "",
    inputClassName = "",
    ...props
  },
  ref
) {
  const hasValue = String(value || "").length > 0;

  function handleClear() {
    if (onClear) {
      onClear();
    } else if (onChange) {
      onChange({ target: { value: "" } });
    }
  }

  return (
    <div className={cn("relative flex items-center", className)}>
      <Search
        className="w-4 h-4 text-[#8E8E93] absolute left-4 pointer-events-none"
        strokeWidth={1.75}
      />
      <input
        ref={ref}
        type="search"
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        className={cn(
          "w-full h-11 rounded-full bg-[#F1F1F1] text-base md:text-sm text-[#141416] placeholder:text-[#8E8E93]",
          "pl-10 pr-12 transition-colors duration-150",
          "focus:outline-none focus:ring-2 focus:ring-[#18181A]/15 focus:bg-[#EFEFEF]",
          "disabled:opacity-50 disabled:cursor-not-allowed",
          "[&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden",
          inputClassName
        )}
        {...props}
      />
      {hasValue ? (
        <button
          type="button"
          onClick={handleClear}
          aria-label="Hapus pencarian"
          className="tap-clean absolute right-1 w-10 h-10 md:w-8 md:h-8 md:right-1.5 rounded-full flex items-center justify-center text-[#5C5C60] hover:text-[#141416] hover:bg-black/5 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" strokeWidth={2} />
        </button>
      ) : (
        shortcutHint && (
          <kbd className="hidden lg:inline-flex items-center justify-center absolute right-3 min-w-[24px] h-6 px-1.5 rounded-md bg-white/90 border border-[#E3E3E3] font-mono text-[11px] font-medium text-[#8E8E93] pointer-events-none select-none">
            {shortcutHint}
          </kbd>
        )
      )}
    </div>
  );
});

export function SelectInput({
  label,
  info,
  helper,
  error,
  leftIcon: LeftIcon,
  options = [],
  placeholder,
  className = "",
  selectClassName = "",
  children,
  ...props
}) {
  return (
    <FieldWrapper label={label} info={info} helper={helper} error={error} className={className} id={props.id}>
      {(field) => (
      <div className="relative flex items-center">
        {LeftIcon && (
          <LeftIcon
            className="w-4 h-4 text-[#5C5C60] absolute left-4 pointer-events-none"
            strokeWidth={1.75}
          />
        )}
        <select
          {...field}
          className={cn(
            "w-full h-11 rounded-full bg-[#F1F1F1] text-sm text-[#141416] appearance-none cursor-pointer text-ellipsis",
            "transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-[#18181A]/15 focus:bg-[#EFEFEF]",
            "disabled:opacity-50 disabled:cursor-not-allowed",
            LeftIcon ? "pl-10" : "pl-4",
            "pr-8 md:pr-10",
            error && "ring-2 ring-[#B91C1C]/30 bg-[#FEECEC]/60",
            selectClassName
          )}
          {...props}
        >
          {placeholder && (
            <option value="" disabled>
              {placeholder}
            </option>
          )}
          {children
            ? children
            : options.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
        </select>
        <ChevronsUpDown
          className="w-4 h-4 text-[#5C5C60] absolute right-3 md:right-4 pointer-events-none"
          strokeWidth={1.75}
        />
      </div>
      )}
    </FieldWrapper>
  );
}

export function Textarea({
  label,
  info,
  helper,
  error,
  className = "",
  textareaClassName = "",
  ...props
}) {
  return (
    <FieldWrapper label={label} info={info} helper={helper} error={error} className={className} id={props.id}>
      {(field) => (
      <textarea
        {...field}
        className={cn(
          "w-full min-h-[96px] rounded-[16px] bg-[#F1F1F1] p-4 text-base md:text-sm text-[#141416] placeholder:text-[#8E8E93] resize-y",
          "transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-[#18181A]/15 focus:bg-[#EFEFEF]",
          "disabled:opacity-50 disabled:cursor-not-allowed",
          error && "ring-2 ring-[#B91C1C]/30 bg-[#FEECEC]/60",
          textareaClassName
        )}
        {...props}
      />
      )}
    </FieldWrapper>
  );
}

/** Kotak centang dengan label di kanannya; seluruh barisnya bisa ditekan. */
export function Checkbox({ label, hint, className = "", ...props }) {
  return (
    <label className={cn("flex items-start gap-3 min-h-11 md:min-h-9 py-1.5 text-[13.5px] leading-snug", className)}>
      <input type="checkbox" className="mt-px w-[18px] h-[18px] accent-[#18181A] shrink-0" {...props} />
      <span className="min-w-0">
        {label}
        {hint && <span className="block text-[12.5px] text-[#5C5C60]">{hint}</span>}
      </span>
    </label>
  );
}
