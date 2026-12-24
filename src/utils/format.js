/**
 * Formatting utilities for Indonesian locale, currency, dates, and medical codes.
 */

export function formatRupiah(amount) {
  const num = Number(amount) || 0;
  return `Rp ${num.toLocaleString("id-ID")}`;
}

export function formatRupiahCompact(amount) {
  const num = Number(amount) || 0;
  if (Math.abs(num) >= 1_000_000) {
    const val = (num / 1_000_000).toFixed(num % 1_000_000 === 0 ? 0 : 1);
    return `Rp ${val.replace(".", ",")}jt`;
  }
  if (Math.abs(num) >= 1_000) {
    return `Rp ${Math.round(num / 1_000)}rb`;
  }
  return `Rp ${num}`;
}

export function formatNumber(num) {
  return (Number(num) || 0).toLocaleString("id-ID");
}

export function formatDateShort(dateStr) {
  if (!dateStr) return "-";
  const d = new Date(dateStr.length === 10 ? `${dateStr}T00:00:00` : dateStr);
  return d.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
  });
}

export function formatDateMedium(dateStr) {
  if (!dateStr) return "-";
  const d = new Date(dateStr.length === 10 ? `${dateStr}T00:00:00` : dateStr);
  return d.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function formatTime(dateStr) {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  return d.toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export function toISODate(date) {
  const d = date instanceof Date ? date : new Date(date);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function getReferenceToday() {
  // Uses current local date (in this demo environment, aligned with seed data Dec 2026)
  return toISODate(new Date());
}

export function formatHeaderClock(date = new Date()) {
  const weekday = date.toLocaleDateString("id-ID", { weekday: "long" });
  const dayMonthYear = date.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const time = date.toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return `${weekday}, ${dayMonthYear} · ${time}`;
}

export function cn(...classes) {
  return classes.filter(Boolean).join(" ");
}
