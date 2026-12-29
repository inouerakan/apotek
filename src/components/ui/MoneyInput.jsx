import React, { useLayoutEffect, useRef } from "react";
import { formatNumber } from "../../utils/format";
import { PillInput } from "./Input";

/** Isian rupiah bulat. `value` berupa bilangan bulat, atau null bila kosong. */
export function MoneyInput({ value, onChange, inputClassName = "", ...props }) {
  const ref = useRef(null);
  /** Jarak kursor dari akhir teks, supaya kursor tidak melompat saat titik ribuan berubah. */
  const fromEnd = useRef(null);
  const text = value === null || value === undefined ? "" : formatNumber(value);

  useLayoutEffect(() => {
    if (fromEnd.current === null) return;
    const position = Math.max(0, text.length - fromEnd.current);
    ref.current?.setSelectionRange(position, position);
    fromEnd.current = null;
  }, [text]);

  return (
    <PillInput
      {...props}
      ref={ref}
      prefix="Rp"
      inputMode="numeric"
      autoComplete="off"
      value={text}
      onChange={(event) => {
        const { value: next, selectionStart } = event.target;
        const digits = next.replace(/\D/g, "").slice(0, 12);
        fromEnd.current = next.length - selectionStart;
        onChange(digits === "" ? null : Number(digits));
      }}
      inputClassName={`font-mono tabular-nums ${inputClassName}`}
    />
  );
}
