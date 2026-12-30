/** Bentuk laporan yang siap dirender. Hanya data polos, karena dikirim ke worker thread. */
export type CellKind = "text" | "date" | "datetime" | "qty" | "money" | "percent" | "int";

/** `date` berupa YYYY-MM-DD, `datetime` berupa ISO-8601, selain `text` berupa angka. */
export type Cell = string | number | null;

export interface Column {
  header: string;
  kind: CellKind;
  /** Lebar relatif, kira-kira jumlah karakter. */
  width: number;
}

export interface Table {
  name: string;
  columns: Column[];
  rows: Cell[][];
  /** Sejajar dengan kolom; null bila tabel ini tidak punya total. */
  totals: Cell[] | null;
}

export interface Report {
  pharmacy: string;
  title: string;
  /** Periode dan saringan, satu baris per keterangan. */
  subtitle: string[];
  /** ISO-8601. */
  generatedAt: string;
  generatedBy: string;
  tables: Table[];
}

export interface RenderJob {
  format: "PDF" | "XLSX" | "CSV";
  report: Report;
  path: string;
}

export interface RenderResult {
  sizeBytes: number;
  sha256: string;
}
