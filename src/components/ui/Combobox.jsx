import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import { Check, Loader2, Search } from "lucide-react";
import { useDebounced, useQuery } from "../../hooks/useApp";
import { cn } from "../../utils/format";
import { notify } from "../../utils/notify";
import { FieldWrapper } from "./Input";

/**
 * Pencarian dengan daftar saran dari server.
 *
 * - `value`: item terpilih atau null. Mengetik lagi membatalkan pilihan, jadi teks dan pilihan tidak pernah berbeda.
 * - `search(text)`: memanggil service; harus stabil (useCallback atau fungsi modul).
 * - `text` + `onText`: opsional, bila teks yang tidak cocok dengan daftar tetap boleh dipakai. Enter lalu tidak
 *   pernah mengganti teks yang diketik dengan saran, kecuali sarannya dipilih dengan tombol panah.
 * - `isExact(item, text)`: item yang langsung dipilih saat Enter, misalnya hasil pindai barcode.
 * - `clearOnEnter`: untuk keranjang kasir. Enter langsung mengosongkan isian dan mencari di belakang, sehingga
 *   pindaian berikutnya tidak menyambung ke kode yang masih dicari.
 */
export function Combobox({
  label,
  helper,
  error,
  placeholder,
  value = null,
  onSelect,
  search,
  getLabel = (item) => item.name,
  renderOption = getLabel,
  isExact = () => false,
  text,
  onText,
  requireSelection = false,
  clearOnEnter = false,
  emptyText = "Tidak ditemukan.",
  footer,
  icon: Icon = Search,
  inputRef,
  inputClassName = "",
  className = "",
  ...props
}) {
  const listId = useId();
  const localRef = useRef(null);
  const ref = inputRef ?? localRef;
  const rootRef = useRef(null);
  const [innerText, setInnerText] = useState("");
  const [open, setOpen] = useState(false);
  const [lookups, setLookups] = useState(0);
  const isFreeText = Boolean(onText);
  /** Baris yang disorot dengan panah; kembali ke awal setiap kali daftarnya berganti. */
  const [highlight, setHighlight] = useState({ data: null, index: 0 });

  const typed = text ?? innerText;
  const setTyped = onText ?? setInnerText;
  const query = typed.trim();
  const settled = useDebounced(query, 200);
  const load = useCallback(() => search(settled), [search, settled]);
  const { data, error: loadError, loading } = useQuery(open ? load : null);
  const items = data ?? [];
  const active = highlight.data === data ? highlight.index : isFreeText ? -1 : 0;
  const setActive = (index) => setHighlight({ data, index });
  const isCurrent = settled === query && !loading;

  useEffect(() => {
    ref.current?.setCustomValidity(requireSelection && !value ? "Pilih salah satu dari daftar." : "");
  }, [ref, requireSelection, value]);

  function choose(item) {
    setTyped("");
    setOpen(false);
    onSelect(item);
  }

  /** Enter sebelum saran selesai dimuat, misalnya dari pemindai barcode. */
  async function chooseNow() {
    if (clearOnEnter) {
      setTyped("");
      setOpen(false);
    }
    setLookups((count) => count + 1);
    const result = await search(query);
    setLookups((count) => count - 1);
    const found = result.ok ? result.data : [];
    const only = !isFreeText && found.length === 1 ? found[0] : null;
    const match = found.find((item) => isExact(item, query)) ?? only;
    if (match && clearOnEnter && ref.current) return onSelect(match);
    // Isian yang berubah selama pencarian adalah kehendak terbaru pengguna, jadi tidak ditimpa.
    if (ref.current?.value.trim() !== (clearOnEnter ? "" : query)) {
      if (clearOnEnter) notify(`“${query}” belum ditambahkan. ${result.ok ? "Cari lagi lalu pilih dari daftar." : result.error}`, "error");
      return;
    }
    if (match) return choose(match);
    setTyped(query);
    setOpen(!result.ok || !isFreeText);
  }

  function handleKeyDown(event) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      const step = event.key === "ArrowDown" ? 1 : -1;
      if (items.length) setActive(active < 0 ? (step > 0 ? 0 : items.length - 1) : (active + step + items.length) % items.length);
    } else if (event.key === "Enter" && !value && query) {
      event.preventDefault();
      const exact = isCurrent ? items.find((item) => isExact(item, query)) : null;
      if (exact) choose(exact);
      else if (open && isCurrent && items[active]) choose(items[active]);
      else void chooseNow();
    } else if (event.key === "Escape" && open) {
      event.nativeEvent.stopPropagation();
      setOpen(false);
    }
  }

  return (
    <div
      ref={rootRef}
      className={cn("relative", className)}
      onBlur={(event) => {
        if (!rootRef.current?.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <FieldWrapper label={label} helper={helper} error={error}>
        {(attributes) => (
          <div className="relative flex items-center">
            <Icon
              className="w-4 h-4 text-[#5C5C60] absolute left-4 pointer-events-none"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <input
              {...attributes}
              ref={ref}
              type="text"
              role="combobox"
              autoComplete="off"
              aria-autocomplete="list"
              aria-expanded={open}
              aria-controls={listId}
              aria-activedescendant={open && items[active] ? `${listId}-${active}` : undefined}
              aria-label={label ? undefined : placeholder}
              placeholder={placeholder}
              value={value ? getLabel(value) : typed}
              onChange={(event) => {
                if (value) onSelect(null);
                setTyped(event.target.value);
                setOpen(true);
              }}
              onFocus={(event) => {
                if (value) event.target.select();
              }}
              onClick={() => value || setOpen(true)}
              onKeyDown={handleKeyDown}
              className={cn(
                "w-full h-11 rounded-full bg-[#F1F1F1] pl-10 pr-10 text-base md:text-sm text-[#141416] placeholder:text-[#8E8E93]",
                "transition-colors focus:bg-[#EFEFEF] disabled:opacity-50",
                error && "ring-2 ring-[#B91C1C]/30 bg-[#FEECEC]/60",
                inputClassName
              )}
              {...props}
            />
            <span className="absolute right-4 pointer-events-none">
              {(open && !isCurrent) || lookups > 0 ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#5C5C60]" aria-label="Mencari" />
              ) : value ? (
                <Check className="w-4 h-4 text-[#166534]" strokeWidth={2.25} aria-label="Terpilih" />
              ) : null}
            </span>
          </div>
        )}
      </FieldWrapper>

      {open && (
        <div
          onMouseDown={(event) => event.preventDefault()}
          className="absolute top-[calc(100%+6px)] left-0 right-0 z-30 rounded-[18px] bg-white border border-[#E5E5E5] shadow-[0_12px_28px_rgba(0,0,0,0.1)] p-1.5"
        >
          <ul id={listId} role="listbox" aria-label={label || placeholder} className="max-h-64 overflow-y-auto overscroll-contain">
            {items.map((item, index) => (
              <li
                key={item.id}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={index === active}
                onClick={() => choose(item)}
                onMouseEnter={() => setActive(index)}
                className={cn(
                  "tap-clean min-h-11 px-3 py-2 rounded-[13px] text-[13.5px] text-[#141416] flex flex-col justify-center cursor-pointer",
                  index === active && "bg-[#F1F1F1]"
                )}
              >
                {renderOption(item)}
              </li>
            ))}
          </ul>
          {items.length === 0 && (
            <p role="status" className="px-3 py-3 text-[13px] text-[#5C5C60]">
              {loadError ? loadError.error : isCurrent ? emptyText : "Mencari..."}
            </p>
          )}
          {footer && <div className="border-t border-[#EFEFEF] mt-1 pt-1">{footer({ text: query, close: () => setOpen(false) })}</div>}
        </div>
      )}
    </div>
  );
}
