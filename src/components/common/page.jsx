import React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button, Card, DateField, KpiBadge, SelectInput } from "../ui";
import { getWibTodayISO, shiftISODate } from "../../utils/dates";
import { cn, formatNumber } from "../../utils/format";
import { QueryView, Skeleton } from "./states";

export function PageHeader({ title, count, children }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
      <div className="flex flex-wrap items-baseline gap-x-3 min-w-0">
        <h1 className="text-[26px] md:text-[30px] font-medium tracking-[-0.025em] text-[#141416] leading-tight">{title}</h1>
        {count && <span className="text-[12.5px] font-mono text-[#5C5C60] tabular-nums whitespace-nowrap">{count}</span>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

/** Angka utama langsung di atas kanvas, tanpa kartu. items: [{ label, value, badge?, tone?, icon?, onClick? }] */
export function KpiStrip({ items }) {
  return (
    <section
      aria-label="Ringkasan angka"
      className={cn("grid grid-cols-2 gap-x-4 gap-y-5 lg:gap-6 px-0.5", items.length === 3 ? "lg:grid-cols-3" : "lg:grid-cols-4")}
    >
      {items.map(({ label, value, badge, tone, icon, onClick }) => {
        const Tag = onClick ? "button" : "div";
        return (
          <Tag
            key={label}
            type={onClick && "button"}
            onClick={onClick}
            className={cn("flex flex-col gap-1.5 min-w-0 text-left", onClick && "tap-clean group rounded-lg")}
          >
            <span className={cn("text-[12.5px] text-[#5C5C60]", onClick && "underline-offset-4 group-hover:text-[#141416] group-hover:underline")}>
              {label}
            </span>
            <span className="flex items-center gap-2 flex-wrap">
              <span className="text-[21px] md:text-[26px] font-mono font-medium text-[#141416] leading-none whitespace-nowrap">{value}</span>
              {badge && (
                <KpiBadge tone={tone} icon={icon}>
                  {badge}
                </KpiBadge>
              )}
            </span>
          </Tag>
        );
      })}
    </section>
  );
}

const ALIGN = { left: "text-left", right: "text-right", center: "text-center" };

/** Lebar wadah yang memuat tabel selebar `minWidth` tanpa digeser: [kelas tabel, kelas kartu]. */
const FITS = {
  560: ["@min-[600px]:block", "@min-[600px]:hidden"],
  680: ["@min-[728px]:block", "@min-[728px]:hidden"],
  760: ["@min-[808px]:block", "@min-[808px]:hidden"],
  860: ["@min-[908px]:block", "@min-[908px]:hidden"],
  920: ["@min-[968px]:block", "@min-[968px]:hidden"],
};

/**
 * Tabel bila wadahnya cukup lebar, kartu bila tidak, dari satu daftar kolom. `minWidth` salah satu dari FITS.
 *
 * Kolom: { key, header, render(row), align, className, mobile }.
 * `mobile`: "title" (judul kartu), "side" (pojok kanan judul), "actions" (baris tombol), "hidden",
 * atau kosong untuk baris "label: isi".
 */
export function DataList({ query, columns, rowKey = (row) => row.id, onRowClick, rowClassName, empty, onPage, minWidth = 680 }) {
  const rows = query.data ?? [];
  const byRole = (role) => columns.filter((column) => column.mobile === role);
  const details = columns.filter((column) => !column.mobile);
  const [tableFits, cardsFit] = FITS[minWidth];
  const stop = (event) => event.stopPropagation();
  /** Seluruh baris bisa ditekan dengan mouse atau jari; judulnya tombol sungguhan untuk keyboard dan pembaca layar. */
  const cell = (column, row) =>
    onRowClick && column.mobile === "title" ? (
      <button
        type="button"
        onClick={(event) => {
          stop(event);
          onRowClick(row);
        }}
        className="tap-clean block w-full text-left rounded-lg"
      >
        {column.render(row)}
      </button>
    ) : (
      column.render(row)
    );

  return (
    <QueryView
      query={query}
      skeleton={
        <Card className="p-5">
          <Skeleton />
        </Card>
      }
      isEmpty={rows.length === 0}
      empty={<Card>{empty}</Card>}
    >
      {() => (
        <div className={cn("@container space-y-3 transition-opacity", query.loading && "opacity-60")}>
          <Card className={cn("hidden p-5 lg:p-6", tableFits)}>
            <div className="overflow-x-auto -mx-1 px-1">
              <table className="w-full border-collapse" style={{ minWidth }}>
                <thead>
                  <tr className="border-b border-[#EFEFEF]">
                    {columns.map((column) => (
                      <th
                        key={column.key}
                        scope="col"
                        className={cn("text-[11.5px] font-medium text-[#5C5C60] pb-3 px-2.5 first:pl-0 last:pr-0", ALIGN[column.align ?? "left"])}
                      >
                        {column.header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFEFEF]">
                  {rows.map((row) => (
                    <tr
                      key={rowKey(row)}
                      onClick={onRowClick && (() => onRowClick(row))}
                      className={cn("transition-colors", onRowClick && "cursor-pointer hover:bg-[#FAFAFA]", rowClassName?.(row))}
                    >
                      {columns.map((column) => (
                        <td
                          key={column.key}
                          onClick={column.mobile === "actions" ? stop : undefined}
                          className={cn(
                            "py-3 px-2.5 first:pl-0 last:pr-0 text-[13px] text-[#141416]",
                            ALIGN[column.align ?? "left"],
                            column.align === "right" && "whitespace-nowrap",
                            column.className
                          )}
                        >
                          {cell(column, row)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <ul className={cn("grid gap-3 items-start @2xl:grid-cols-2", cardsFit)}>
            {rows.map((row) => (
              <li
                key={rowKey(row)}
                onClick={onRowClick && (() => onRowClick(row))}
                className={cn(
                  "tap-clean bg-white rounded-[22px] border border-[#EFEFEF] p-4 space-y-3 shadow-[0_1px_2px_rgba(0,0,0,0.025)]",
                  onRowClick && "cursor-pointer active:bg-[#F9F9F9]",
                  rowClassName?.(row)
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    {byRole("title").map((column) => (
                      <React.Fragment key={column.key}>{cell(column, row)}</React.Fragment>
                    ))}
                  </div>
                  <div className="shrink-0 text-right">
                    {byRole("side").map((column) => (
                      <React.Fragment key={column.key}>{column.render(row)}</React.Fragment>
                    ))}
                  </div>
                </div>
                {details.length > 0 && (
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
                    {details.map((column) => (
                      <div key={column.key} className="min-w-0">
                        <dt className="text-[11.5px] text-[#5C5C60]">{column.header}</dt>
                        <dd className="text-[13px] text-[#141416] break-words">{column.render(row)}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                {byRole("actions").map((column) => (
                  <div key={column.key} onClick={stop} className="flex flex-wrap items-center gap-2 [&>*]:flex-1">
                    {column.render(row)}
                  </div>
                ))}
              </li>
            ))}
          </ul>

          <Pagination meta={query.meta} onPage={onPage} />
        </div>
      )}
    </QueryView>
  );
}

export function Pagination({ meta, onPage }) {
  if (!meta || !onPage || meta.totalPages <= 1) return null;
  const { page, pageSize, total, totalPages } = meta;
  return (
    <nav aria-label="Halaman" className="flex items-center justify-between gap-3">
      <span className="text-[12.5px] font-mono text-[#5C5C60] tabular-nums">
        {formatNumber((page - 1) * pageSize + 1)}–{formatNumber(Math.min(page * pageSize, total))} dari {formatNumber(total)}
      </span>
      <div className="flex items-center gap-2">
        <Button variant="icon" aria-label="Halaman sebelumnya" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          <ChevronLeft className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
        </Button>
        <Button variant="icon" aria-label="Halaman berikutnya" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>
          <ChevronRight className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
        </Button>
      </div>
    </nav>
  );
}

const PRESETS = {
  today: { label: "Hari ini", from: (today) => today },
  "7d": { label: "7 hari terakhir", from: (today) => shiftISODate(today, -6) },
  "30d": { label: "30 hari terakhir", from: (today) => shiftISODate(today, -29) },
  month: { label: "Bulan ini", from: (today) => `${today.slice(0, 8)}01` },
};

/** Periode awal sebuah halaman, misalnya periodOf("30d"). `custom` dipakai saat tanggal diisi sendiri. */
export function periodOf(preset) {
  const today = getWibTodayISO();
  return { preset, dateFrom: PRESETS[preset]?.from(today) ?? "", dateTo: preset === "all" ? "" : today };
}

/**
 * Saringan dan tombol di atas daftar: dua kolom di ponsel, sebaris di layar lebar. Anak yang perlu selebar layar
 * di ponsel memakai `col-span-2`.
 */
export const Toolbar = ({ children }) => (
  <div className="grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:items-center sm:gap-3">{children}</div>
);

/** `onCard` dipakai di atas kartu atau dialog putih, supaya isiannya tetap terlihat. */
export function PeriodFilter({ value, onChange, allowAll = false, onCard = false }) {
  const options = [
    ...(allowAll ? [{ value: "all", label: "Semua tanggal" }] : []),
    ...Object.entries(PRESETS).map(([preset, { label }]) => ({ value: preset, label })),
    { value: "custom", label: "Pilih tanggal" },
  ];
  return (
    <div className={cn("grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:items-start", value.preset === "custom" && "col-span-2")}>
      <SelectInput
        aria-label="Periode"
        value={value.preset}
        options={options}
        onChange={(event) =>
          onChange(event.target.value === "custom" ? { ...value, preset: "custom" } : periodOf(event.target.value))
        }
        className="col-span-2 sm:w-[180px]"
        selectClassName={onCard ? "" : "bg-white"}
      />
      {value.preset === "custom" && (
        <>
          <DateField
            floating={!onCard}
            aria-label="Dari tanggal"
            value={value.dateFrom}
            max={value.dateTo || undefined}
            onChange={(dateFrom) => onChange({ ...value, dateFrom })}
            className="sm:w-[168px]"
            inputClassName={onCard ? undefined : "bg-white"}
          />
          <DateField
            floating={!onCard}
            align="right"
            aria-label="Sampai tanggal"
            value={value.dateTo}
            min={value.dateFrom || undefined}
            onChange={(dateTo) => onChange({ ...value, dateTo })}
            className="sm:w-[168px]"
            inputClassName={onCard ? undefined : "bg-white"}
          />
        </>
      )}
    </div>
  );
}

/** Daftar "label: isi" untuk panel detail. items: [[label, isi]] */
export function Facts({ items }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-2.5 text-[13px]">
      {items.map(([label, value]) => (
        <React.Fragment key={label}>
          <dt className="text-[#5C5C60]">{label}</dt>
          <dd className="text-[#141416] font-medium break-words min-w-0">{value}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}

/** Judul bagian di dalam panel atau kartu, dengan aksi di kanan. */
export function Section({ title, action, children }) {
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[14.5px] font-semibold text-[#141416]">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}
