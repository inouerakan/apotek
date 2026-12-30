import React from "react";
import { fromQtyInput } from "../../utils/format";
import { PillInput } from "./Input";

/** Jumlah dengan koma desimal. `value` dan `onChange` berupa teks, supaya "0," sempat diketik. */
export function QtyInput({ value, onChange, precision = 3, inputClassName = "", ...props }) {
  return (
    <PillInput
      {...props}
      inputMode={precision ? "decimal" : "numeric"}
      autoComplete="off"
      value={value}
      onChange={({ target }) => (target.value === "" || fromQtyInput(target.value, precision) !== null) && onChange(target.value)}
      inputClassName={`font-mono tabular-nums ${inputClassName}`}
    />
  );
}
