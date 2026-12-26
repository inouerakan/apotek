import { APP_CONFIG } from "../services/config";

const WIB_TIMEZONE = APP_CONFIG.TIMEZONE || "Asia/Jakarta";
const WIB_OFFSET = "+07:00";

const MONTH_SHORT_ID = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

/**
 * Extract date/time parts reliably in Asia/Jakarta (WIB) regardless of host OS timezone.
 */
function getZonedParts(dateInput = new Date(), timeZone = WIB_TIMEZONE) {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) return null;

  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });

  const parts = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== "literal") parts[part.type] = part.value;
  }

  // Some Intl implementations emit "24" for midnight
  if (parts.hour === "24") parts.hour = "00";
  return parts;
}

/**
 * Returns today's date in WIB as "YYYY-MM-DD".
 */
export function getWibTodayISO(dateInput = new Date()) {
  const parts = getZonedParts(dateInput);
  if (!parts) return "";
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/**
 * Returns an ISO-8601 timestamp anchored to WIB (+07:00), e.g. "2026-12-25T08:30:12+07:00".
 */
export function nowWibISO(dateInput = new Date()) {
  const parts = getZonedParts(dateInput);
  if (!parts) return new Date().toISOString();
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}${WIB_OFFSET}`;
}

/**
 * Shift a "YYYY-MM-DD" date string by N days safely in UTC math.
 */
export function shiftISODate(isoDate, deltaDays) {
  const [y, m, d] = String(isoDate).split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

/**
 * Formats ISO date/timestamp to "25 Des 2026" in WIB.
 */
export function formatDateWIB(value) {
  if (!value) return "-";
  const normalized =
    typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
      ? `${value}T00:00:00${WIB_OFFSET}`
      : value;
  const parts = getZonedParts(normalized);
  if (!parts) return "-";
  const monthIdx = Math.max(0, Math.min(11, parseInt(parts.month, 10) - 1));
  return `${parseInt(parts.day, 10)} ${MONTH_SHORT_ID[monthIdx]} ${parts.year}`;
}

/**
 * Formats ISO date/timestamp to short label "25 Des" in WIB.
 */
export function formatDateShortWIB(value) {
  if (!value) return "-";
  const normalized =
    typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
      ? `${value}T00:00:00${WIB_OFFSET}`
      : value;
  const parts = getZonedParts(normalized);
  if (!parts) return "-";
  const monthIdx = Math.max(0, Math.min(11, parseInt(parts.month, 10) - 1));
  return `${parseInt(parts.day, 10)} ${MONTH_SHORT_ID[monthIdx]}`;
}

/**
 * Formats ISO timestamp to "08:30 WIB".
 */
export function formatTimeWIB(value) {
  if (!value) return "-";
  const parts = getZonedParts(value);
  if (!parts) return "-";
  return `${parts.hour}:${parts.minute} WIB`;
}

/**
 * Formats ISO timestamp to PRD standard: "25 Des 2026 • 08:30 WIB".
 */
export function formatTimestampWIB(value) {
  if (!value) return "-";
  const parts = getZonedParts(value);
  if (!parts) return "-";
  const monthIdx = Math.max(0, Math.min(11, parseInt(parts.month, 10) - 1));
  return `${parseInt(parts.day, 10)} ${MONTH_SHORT_ID[monthIdx]} ${parts.year} • ${parts.hour}:${parts.minute} WIB`;
}

/**
 * Platform & viewport detection helpers (safe in SSR / Node / Desktop / Mobile WebView).
 */
export function isTauriRuntime() {
  if (typeof window === "undefined") return false;
  return Boolean(window.__TAURI_INTERNALS__ || window.__TAURI__);
}

export function isTouchDevice() {
  if (typeof window === "undefined") return false;
  if (typeof navigator !== "undefined" && navigator.maxTouchPoints > 0) return true;
  if (typeof window.matchMedia === "function") {
    return window.matchMedia("(pointer: coarse)").matches;
  }
  return false;
}

export function getViewportInfo() {
  if (typeof window === "undefined") {
    return { width: 1280, height: 800, isMobile: false, isTablet: false, isDesktop: true };
  }
  const width = window.innerWidth || 1280;
  const height = window.innerHeight || 800;
  return {
    width,
    height,
    isMobile: width < 768,
    isTablet: width >= 768 && width < 1024,
    isDesktop: width >= 1024,
  };
}

export function detectPlatform() {
  const ua =
    typeof navigator !== "undefined" ? String(navigator.userAgent || "").toLowerCase() : "";
  const isMobileUa = /android|iphone|ipad|ipod|mobile/.test(ua);
  const { isMobile } = getViewportInfo();
  const inTauri = isTauriRuntime();

  if (inTauri) {
    return isMobileUa ? "mobile-tauri" : "desktop-tauri";
  }
  return isMobileUa || isMobile ? "mobile-web" : "desktop-web";
}

/**
 * Cross-platform CSV export helpers.
 */
export function escapeCsvCell(value) {
  const str = String(value ?? "");
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function sanitizeFilename(name, fallback = "export.csv", extension = ".csv") {
  const ext = extension.startsWith(".") ? extension : `.${extension}`;
  const cleaned = String(name || "")
    .trim()
    .replace(/[\\/:*?"<>|]+/g, "-")
    .replace(/\s+/g, "-");
  if (!cleaned) return fallback;
  return cleaned.toLowerCase().endsWith(ext.toLowerCase())
    ? cleaned
    : `${cleaned}${ext}`;
}

export function buildCsvContent(headers, rows) {
  const lines = [];
  if (Array.isArray(headers) && headers.length > 0) {
    lines.push(headers.map(escapeCsvCell).join(","));
  }
  for (const row of rows || []) {
    lines.push((Array.isArray(row) ? row : []).map(escapeCsvCell).join(","));
  }
  // UTF-8 BOM ensures Excel / LibreOffice Calc renders Indonesian characters cleanly
  return "\uFEFF" + lines.join("\r\n");
}

/**
 * Shared cross-platform file delivery helper (Mobile Web Share Sheet -> Blob download fallback).
 * Keeping this centralized makes future Tauri fs/share plugin migration a single-place update.
 */
async function deliverBlobCrossPlatform({
  blob,
  filename,
  mimeType,
  rowCount,
  kindLabel = "file",
}) {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return {
      ok: false,
      error: `Export ${kindLabel} hanya tersedia di antarmuka aplikasi.`,
    };
  }

  // On mobile/touch devices, prefer native Web Share Sheet when File sharing is supported
  const platform = detectPlatform();
  const isMobile = platform.startsWith("mobile");
  if (
    isMobile &&
    typeof File !== "undefined" &&
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function"
  ) {
    try {
      const file = new File([blob], filename, { type: mimeType });
      if (
        typeof navigator.canShare !== "function" ||
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share({ title: filename, files: [file] });
        return { ok: true, data: { filename, rowCount, method: "share" } };
      }
    } catch (err) {
      if (err?.name === "AbortError") {
        return {
          ok: true,
          data: { filename, rowCount, method: "share", cancelled: true },
        };
      }
      // Fall through to standard Blob download fallback
    }
  }

  try {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.rel = "noopener";
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return { ok: true, data: { filename, rowCount, method: "download" } };
  } catch {
    return {
      ok: false,
      error: `Perangkat ini gagal mengunduh ${kindLabel} secara otomatis.`,
    };
  }
}

/**
 * Exports CSV safely across Desktop browsers, Tauri webviews, and Mobile Web Share Sheet.
 * Returns Promise<{ ok: boolean, data?: { filename, rowCount, method, cancelled? }, error?: string }>.
 */
export async function exportCsv({ filename = "histori-apotek.csv", headers = [], rows = [] }) {
  const safeName = sanitizeFilename(filename, "histori-apotek.csv", ".csv");
  const rowCount = Array.isArray(rows) ? rows.length : 0;

  if (rowCount === 0) {
    return { ok: false, error: "Tidak ada data untuk diekspor." };
  }

  const csvContent = buildCsvContent(headers, rows);
  const mimeType = "text/csv;charset=utf-8;";
  const blob = new Blob([csvContent], { type: mimeType });

  return deliverBlobCrossPlatform({
    blob,
    filename: safeName,
    mimeType,
    rowCount,
    kindLabel: "CSV",
  });
}

const EXCEL_MIME_TYPE =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const EXCEL_HEADER_STYLE = {
  fontWeight: "bold",
  backgroundColor: "#F1F1F1",
  textColor: "#141416",
  borderColor: "#D4D4D8",
  bottomBorderStyle: "thin",
  alignVertical: "center",
  height: 24,
  wrap: true,
};

function sanitizeExcelSheetName(name = "Data") {
  const cleaned = String(name || "Data")
    .replace(/[\\/?*[\]:]/g, " ")
    .trim();
  return (cleaned || "Data").slice(0, 31);
}

/**
 * Builds typed 2D sheetData & auto-fitted column widths for write-excel-file v4.
 * Numeric columns are emitted with explicit `type: Number` so Excel SUM/sort works natively.
 */
export function buildExcelPayload({ sheetName = "Data", columns = [], rows = [] }) {
  const safeColumns = Array.isArray(columns) ? columns : [];
  const safeRows = Array.isArray(rows) ? rows : [];

  const maxLengths = safeColumns.map((col) =>
    Math.max(col.width || 12, String(col.header || "").length + 4)
  );

  const headerRow = safeColumns.map((col) => ({
    type: String,
    value: String(col.header || ""),
    align: col.align || (col.type === "number" ? "right" : "left"),
    ...EXCEL_HEADER_STYLE,
  }));

  const bodyRows = safeRows.map((row) =>
    safeColumns.map((col, colIdx) => {
      const rawValue = Array.isArray(row) ? row[colIdx] : row?.[col.key];

      if (col.type === "number") {
        const numeric = Number(rawValue);
        const safeNum = Number.isFinite(numeric) ? numeric : 0;
        const len = String(safeNum).length + 3;
        if (len > maxLengths[colIdx]) maxLengths[colIdx] = len;
        return {
          type: Number,
          value: safeNum,
          align: col.align || "right",
          alignVertical: "center",
        };
      }

      const str = String(rawValue ?? "");
      const longestLine = str
        .split(/\r?\n/)
        .reduce((max, line) => Math.max(max, line.length), 0);
      const len = longestLine + 3;
      if (len > maxLengths[colIdx]) maxLengths[colIdx] = len;

      return {
        type: String,
        value: str,
        align: col.align || "left",
        alignVertical: "center",
        wrap: true,
      };
    })
  );

  const sheetColumns = maxLengths.map((len, idx) => ({
    width: Math.min(safeColumns[idx].maxWidth || 44, Math.max(10, len)),
  }));

  return {
    sheetData: [headerRow, ...bodyRows],
    sheetOptions: {
      sheet: sanitizeExcelSheetName(sheetName),
      columns: sheetColumns,
      stickyRowsCount: 1,
    },
  };
}

/**
 * Generates an `.xlsx` ArrayBuffer purely in JS (lazy-loaded on demand — zero initial bundle cost).
 */
export async function generateExcelArrayBuffer({ sheetName = "Data", columns = [], rows = [] }) {
  const { default: writeXlsxFile } = await import(
    "write-excel-file/universal-single-thread"
  );
  const { sheetData, sheetOptions } = buildExcelPayload({ sheetName, columns, rows });
  return writeXlsxFile(sheetData, sheetOptions).toArrayBuffer();
}

/**
 * Exports an `.xlsx` workbook safely across Desktop browsers, Tauri webviews, and Mobile Web Share Sheet.
 * Dynamically imports `write-excel-file` only when user triggers Export Excel.
 * Returns Promise<{ ok: boolean, data?: { filename, rowCount, method, cancelled? }, error?: string }>.
 */
export async function exportExcel({
  filename = "laporan-apotek.xlsx",
  sheetName = "Data",
  columns = [],
  rows = [],
}) {
  const safeName = sanitizeFilename(filename, "laporan-apotek.xlsx", ".xlsx");
  const rowCount = Array.isArray(rows) ? rows.length : 0;

  if (rowCount === 0) {
    return { ok: false, error: "Tidak ada data untuk diekspor." };
  }

  try {
    const { default: writeXlsxFile } = await import(
      "write-excel-file/universal-single-thread"
    );
    const { sheetData, sheetOptions } = buildExcelPayload({
      sheetName,
      columns,
      rows,
    });
    const blob = await writeXlsxFile(sheetData, sheetOptions).toBlob();

    return deliverBlobCrossPlatform({
      blob,
      filename: safeName,
      mimeType: EXCEL_MIME_TYPE,
      rowCount,
      kindLabel: "Excel (.xlsx)",
    });
  } catch (err) {
    return {
      ok: false,
      error: err?.message || "Gagal membuat file Excel (.xlsx).",
    };
  }
}

/**
 * Copy summary text safely across Desktop & Mobile WebViews.
 */
export async function copyTextToClipboard(text) {
  const value = String(text ?? "");
  if (!value) return { ok: false, error: "Teks kosong." };

  if (
    typeof navigator !== "undefined" &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === "function"
  ) {
    try {
      await navigator.clipboard.writeText(value);
      return { ok: true, data: { method: "clipboard" } };
    } catch {
      // Fallback below
    }
  }

  if (typeof document !== "undefined") {
    try {
      const textarea = document.createElement("textarea");
      textarea.value = value;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand("copy");
      document.body.removeChild(textarea);
      if (copied) return { ok: true, data: { method: "execCommand" } };
    } catch {
      // Ignore and report failure
    }
  }

  return { ok: false, error: "Gagal menyalin teks ke clipboard." };
}

/**
 * Safe compact print trigger with fallback message on mobile WebViews without print support.
 */
export function printCompactReceipt() {
  if (typeof window !== "undefined" && typeof window.print === "function") {
    try {
      window.print();
      return { ok: true, data: { method: "print" } };
    } catch {
      return {
        ok: false,
        error: "Fitur cetak tidak tersedia di perangkat ini. Gunakan Salin Ringkasan.",
      };
    }
  }
  return {
    ok: false,
    error: "Fitur cetak tidak tersedia di perangkat ini. Gunakan Salin Ringkasan.",
  };
}

/**
 * Clean Apograph / Kopi Resep print helper.
 * Clones the target document element into a dedicated `#print-portal-root` directly under `body`
 * so `@media print` hides navbar, sidebar, modal backdrop, and action buttons cleanly without blank pages.
 */
export function printApographDocument(sourceElement) {
  if (
    typeof window === "undefined" ||
    typeof document === "undefined" ||
    typeof window.print !== "function"
  ) {
    return {
      ok: false,
      error: "Fitur cetak tidak tersedia di perangkat ini. Gunakan Salin Ringkasan.",
    };
  }

  if (!sourceElement) {
    return printCompactReceipt();
  }

  const PORTAL_ID = "print-portal-root";
  const BODY_CLASS = "printing-apograph";

  try {
    let portal = document.getElementById(PORTAL_ID);
    if (!portal) {
      portal = document.createElement("div");
      portal.id = PORTAL_ID;
      document.body.appendChild(portal);
    }

    portal.innerHTML = "";
    const cloneNode = sourceElement.cloneNode(true);
    portal.appendChild(cloneNode);
    document.body.classList.add(BODY_CLASS);

    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      document.body.classList.remove(BODY_CLASS);
      if (portal) portal.innerHTML = "";
      window.removeEventListener("afterprint", cleanup);
    };

    window.addEventListener("afterprint", cleanup, { once: true });
    window.print();

    // Fallback cleanup for webviews that don't reliably emit `afterprint`
    window.setTimeout(cleanup, 1200);
    return { ok: true, data: { method: "print-portal" } };
  } catch {
    document.body.classList.remove(BODY_CLASS);
    return {
      ok: false,
      error: "Fitur cetak tidak tersedia di perangkat ini. Gunakan Salin Ringkasan.",
    };
  }
}
