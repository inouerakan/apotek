import { sql } from "drizzle-orm";
import { can, type Context } from "../../common/context.js";
import { moneyToNumber, multiplyQtyPrice, qtyFromDb, qtyToNumber } from "../../common/decimal.js";
import { AppError, invalid } from "../../common/errors.js";
import { purchaseInvoiceItems, purchaseInvoices, suppliers } from "../../db/schema/index.js";
import { iso, where } from "../../db/sql.js";
import * as inventory from "../inventory/inventory.repository.js";
import { medicineLabel } from "../medicines/medicines.lookup.js";
import { listItems, listPrescriptions } from "../prescriptions/prescriptions.repository.js";
import { findInvoices, invoiceConditions } from "../purchases/purchases.service.js";
import { resolveRange, type DateRange } from "../reports/report-range.js";
import * as reports from "../reports/reports.repository.js";
import { movementSummaryDto, money, profitReport, qty, scopedSales } from "../reports/reports.service.js";
import type { SaleFilter } from "../sales/sales.schemas.js";
import type { CreateExportInput, ExportType, FiltersOf } from "./exports.schemas.js";
import * as labels from "./labels.js";
import { label } from "./labels.js";
import type { Cell, CellKind, Table } from "./render/report.js";

interface ColumnSpec<R> {
  header: string;
  kind: CellKind;
  width: number;
  value: (row: R) => Cell;
  /** Dijumlahkan di baris total. Qty tidak dijumlahkan karena satuannya bisa berbeda. */
  total?: boolean;
  /** false: kolom tidak ikut sama sekali, misalnya harga pokok bagi yang tidak berhak. */
  show?: boolean;
}

function buildTable<R>(name: string, specs: ColumnSpec<R>[], rows: readonly R[]): Table {
  const columns = specs.filter((spec) => spec.show !== false);
  const cells = rows.map((row) => columns.map((column) => column.value(row)));
  const total = (index: number) =>
    moneyToNumber(cells.reduce((sum, row) => sum + BigInt(Number(row[index] ?? 0)), 0n));
  return {
    name,
    columns: columns.map(({ header, kind, width }) => ({ header, kind, width })),
    rows: cells,
    totals:
      rows.length > 0 && columns.some((column) => column.total)
        ? columns.map((column, index) => (column.total ? total(index) : index === 0 ? "Total" : null))
        : null,
  };
}

/** Batas baris per berkas; satu baris lebih diambil untuk mengetahui bahwa datanya terpotong. */
export interface Limit {
  rows: number;
  hint: string;
}
const everything = (limit: Limit) => ({ page: 1, pageSize: limit.rows + 1 });

function assertComplete<R>(rows: R[], limit: Limit): R[] {
  if (rows.length > limit.rows) {
    throw invalid(`Data lebih dari ${limit.rows.toLocaleString("id-ID")} baris. ${limit.hint}`);
  }
  return rows;
}

export interface ExportContent {
  range: DateRange | null;
  tables: Table[];
}

// ---------------------------------------------------------------------------------------------------------------------
// Penjualan

interface SaleExportRow extends Record<string, unknown> {
  sold_at: string;
  receipt_no: string;
  sale_type: string;
  patient_name: string | null;
  medical_record_no: string | null;
  prescription_no: string | null;
  doctor_name: string | null;
  cashier_name: string;
  methods: string[];
  subtotal: string;
  discount_total: string;
  consultation_fee: string;
  grand_total: string;
  cost: string;
  voided_at: string | null;
  voided_by_name: string | null;
  void_reason: string | null;
}

async function saleRows(ctx: Context, filter: SaleFilter, limit: Limit) {
  const result = await ctx.db.execute<SaleExportRow>(sql`
    select ${iso(sql`s.sold_at`)} as sold_at, s.receipt_no, s.sale_type, s.patient_name_snapshot as patient_name,
      s.medical_record_no_snapshot as medical_record_no, p.prescription_no, d.name as doctor_name,
      s.cashier_name_snapshot as cashier_name, s.subtotal, s.discount_total, s.consultation_fee, s.grand_total,
      (select coalesce(sum(si.cost_total_snapshot), 0) from sale_items si where si.sale_id = s.id) as cost,
      (select coalesce(json_agg(distinct sp.method), '[]') from sale_payments sp where sp.sale_id = s.id) as methods,
      ${iso(sql`s.voided_at`)} as voided_at, v.display_name as voided_by_name, s.void_reason
    from sales s
    left join prescriptions p on p.id = s.prescription_id
    left join doctors d on d.id = p.doctor_id
    left join users v on v.id = s.voided_by
    ${where(scopedSales(ctx, filter))}
    order by s.sold_at, s.receipt_no limit ${limit.rows + 1}
  `);
  return assertComplete(result.rows, limit);
}

function saleColumns(ctx: Context, isVoided: boolean): ColumnSpec<SaleExportRow>[] {
  const showPatient = can(ctx, "patients.read");
  const showFinance = can(ctx, "reports.finance.read") && !isVoided;
  const profit = (row: SaleExportRow) => money(row.subtotal) - money(row.discount_total) - money(row.cost);
  return [
    { header: "Waktu", kind: "datetime", width: 15, value: (row) => row.sold_at },
    { header: "No. struk", kind: "text", width: 17, value: (row) => row.receipt_no },
    { header: "Jenis", kind: "text", width: 8, value: (row) => label(labels.SALE_TYPE, row.sale_type) },
    { header: "Pasien", kind: "text", width: 20, value: (row) => row.patient_name, show: showPatient },
    { header: "No. RM", kind: "text", width: 11, value: (row) => row.medical_record_no, show: showPatient },
    { header: "No. resep", kind: "text", width: 17, value: (row) => row.prescription_no },
    { header: "Dokter", kind: "text", width: 18, value: (row) => row.doctor_name },
    { header: "Kasir", kind: "text", width: 15, value: (row) => row.cashier_name },
    {
      header: "Pembayaran",
      kind: "text",
      width: 12,
      value: (row) => row.methods.map((method) => label(labels.PAYMENT_METHOD, method)).join(", "),
    },
    { header: "Subtotal obat", kind: "money", width: 12, value: (row) => money(row.subtotal), total: true },
    { header: "Diskon", kind: "money", width: 10, value: (row) => money(row.discount_total), total: true },
    { header: "Konsultasi", kind: "money", width: 11, value: (row) => money(row.consultation_fee), total: true },
    { header: "Total", kind: "money", width: 12, value: (row) => money(row.grand_total), total: true },
    { header: "Harga pokok", kind: "money", width: 12, value: (row) => money(row.cost), total: true, show: showFinance },
    { header: "Laba obat", kind: "money", width: 12, value: profit, total: true, show: showFinance },
    { header: "Dibatalkan", kind: "datetime", width: 15, value: (row) => row.voided_at, show: isVoided },
    { header: "Oleh", kind: "text", width: 14, value: (row) => row.voided_by_name, show: isVoided },
    { header: "Alasan", kind: "text", width: 22, value: (row) => row.void_reason, show: isVoided },
  ];
}

async function salesSummaryTable(ctx: Context, filter: SaleFilter) {
  const conditions = scopedSales(ctx, filter);
  const [totals, payments] = await Promise.all([
    reports.salesTotals(ctx.db, conditions),
    reports.paymentTotals(ctx.db, conditions),
  ]);
  const rows: [string, number][] = [
    ["Penjualan obat", money(totals.subtotal)],
    ["Diskon transaksi", -money(totals.discount_total)],
    ["Biaya konsultasi", money(totals.consultation_fee)],
    ["Total diterima", money(totals.grand_total)],
    ...payments.map(({ method, amount }): [string, number] => [
      `Diterima lewat ${label(labels.PAYMENT_METHOD, method)}`,
      money(amount),
    ]),
    ["Nilai transaksi dibatalkan (tidak termasuk di atas)", money(totals.voided_total)],
  ];
  return buildTable<[string, number]>(
    "Ringkasan",
    [
      { header: "Keterangan", kind: "text", width: 48, value: ([name]) => name },
      { header: "Nilai", kind: "money", width: 18, value: ([, amount]) => amount },
    ],
    rows,
  );
}

/** Transaksi yang dibatalkan dipisah ke tabelnya sendiri supaya total setiap tabel sama dengan jumlah barisnya. */
async function salesExport(ctx: Context, filters: FiltersOf<"SALES">, limit: Limit): Promise<ExportContent> {
  const range = resolveRange(ctx, filters);
  const rows = (status: "PAID" | "VOIDED") => saleRows(ctx, { ...filters, ...range, status }, limit);
  const voidedTable = async () => buildTable("Dibatalkan", saleColumns(ctx, true), await rows("VOIDED"));
  if (filters.status === "VOIDED") return { range, tables: [await voidedTable()] };
  const tables = [buildTable("Transaksi", saleColumns(ctx, false), await rows("PAID"))];
  if (!filters.status) tables.push(await voidedTable());
  tables.push(await salesSummaryTable(ctx, { ...filters, ...range }));
  return { range, tables };
}

interface SaleItemExportRow extends Record<string, unknown> {
  sold_at: string;
  receipt_no: string;
  cashier_name: string;
  medicine_name: string;
  sku: string | null;
  unit: string;
  qty: string;
  unit_selling_price: string;
  line_discount: string;
  line_total: string;
  cost: string;
}

async function saleItemsExport(ctx: Context, filters: FiltersOf<"SALE_ITEMS">, limit: Limit): Promise<ExportContent> {
  const range = resolveRange(ctx, filters);
  const status = filters.status ?? "PAID";
  const result = await ctx.db.execute<SaleItemExportRow>(sql`
    select ${iso(sql`s.sold_at`)} as sold_at, s.receipt_no, s.cashier_name_snapshot as cashier_name,
      i.medicine_name_snapshot as medicine_name, i.sku_snapshot as sku, i.unit_label_snapshot as unit, i.qty,
      i.unit_selling_price, i.line_discount, i.line_total, i.cost_total_snapshot as cost
    from sales s
    left join prescriptions p on p.id = s.prescription_id
    join sale_items i on i.sale_id = s.id
    ${where([
      ...scopedSales(ctx, { ...filters, ...range, status }),
      filters.medicineId ? sql`i.medicine_id = ${filters.medicineId}` : undefined,
    ])}
    order by s.sold_at, s.receipt_no, i.sort_order limit ${limit.rows + 1}
  `);
  const showFinance = can(ctx, "reports.finance.read");
  const table = buildTable<SaleItemExportRow>(
    status === "PAID" ? "Rincian obat" : "Rincian obat dibatalkan",
    [
      { header: "Waktu", kind: "datetime", width: 15, value: (row) => row.sold_at },
      { header: "No. struk", kind: "text", width: 17, value: (row) => row.receipt_no },
      { header: "Kasir", kind: "text", width: 15, value: (row) => row.cashier_name },
      { header: "Obat", kind: "text", width: 28, value: (row) => row.medicine_name },
      { header: "SKU", kind: "text", width: 11, value: (row) => row.sku },
      { header: "Jumlah", kind: "qty", width: 9, value: (row) => qty(row.qty) },
      { header: "Satuan", kind: "text", width: 8, value: (row) => row.unit },
      { header: "Harga", kind: "money", width: 11, value: (row) => money(row.unit_selling_price) },
      { header: "Diskon", kind: "money", width: 10, value: (row) => money(row.line_discount), total: true },
      { header: "Total baris", kind: "money", width: 12, value: (row) => money(row.line_total), total: true },
      { header: "Harga pokok", kind: "money", width: 12, value: (row) => money(row.cost), total: true, show: showFinance },
      {
        header: "Laba (sebelum diskon transaksi)",
        kind: "money",
        width: 14,
        value: (row) => money(row.line_total) - money(row.cost),
        total: true,
        show: showFinance,
      },
    ],
    assertComplete(result.rows, limit),
  );
  return { range, tables: [table] };
}

async function profitExport(ctx: Context, filters: FiltersOf<"PROFIT">): Promise<ExportContent> {
  const report = await profitReport(ctx, filters);
  type Day = (typeof report.by_day)[number];
  type Medicine = (typeof report.by_medicine)[number];
  return {
    range: { dateFrom: report.date_from, dateTo: report.date_to },
    tables: [
      buildTable<Day>(
        "Laba per hari",
        [
          { header: "Tanggal", kind: "date", width: 12, value: (row) => row.date },
          { header: "Omzet obat", kind: "money", width: 15, value: (row) => row.drug_revenue, total: true },
          { header: "Harga pokok", kind: "money", width: 15, value: (row) => row.cost, total: true },
          { header: "Laba kotor", kind: "money", width: 15, value: (row) => row.gross_profit, total: true },
          { header: "Margin", kind: "percent", width: 9, value: (row) => row.margin_percent },
          { header: "Diskon transaksi", kind: "money", width: 14, value: (row) => row.transaction_discount, total: true },
          { header: "Biaya konsultasi", kind: "money", width: 15, value: (row) => row.consultation_fee, total: true },
        ],
        report.by_day,
      ),
      buildTable<Medicine>(
        "Laba per obat",
        [
          { header: "Obat", kind: "text", width: 34, value: (row) => row.medicine_name },
          { header: "Jumlah", kind: "qty", width: 10, value: (row) => row.qty },
          { header: "Satuan", kind: "text", width: 9, value: (row) => row.unit },
          { header: "Omzet", kind: "money", width: 14, value: (row) => row.revenue, total: true },
          { header: "Harga pokok", kind: "money", width: 14, value: (row) => row.cost, total: true },
          { header: "Laba (sebelum diskon transaksi)", kind: "money", width: 16, value: (row) => row.gross_profit, total: true },
          { header: "Margin", kind: "percent", width: 9, value: (row) => row.margin_percent },
        ],
        report.by_medicine,
      ),
    ],
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Persediaan dan pembelian

async function stockExport(ctx: Context, filters: FiltersOf<"STOCK">, limit: Limit): Promise<ExportContent> {
  const showExpired = can(ctx, "inventory.expired.read");
  const showCost = can(ctx, "pricing.read");
  const page = everything(limit);
  const stock = assertComplete(await inventory.listStock(ctx.db, ctx.today, { ...filters, ...page }), limit);
  const listed = new Set(stock.map((row) => row.medicine_id));
  const batches = assertComplete(
    await inventory.listBatches(ctx.db, ctx.today, { ...page, status: "IN_STOCK" }, showExpired),
    limit,
  ).filter((batch) => listed.has(batch.medicine_id));
  const batchValue = (row: inventory.BatchRow) =>
    moneyToNumber(multiplyQtyPrice(qtyFromDb(row.remaining_qty), BigInt(row.unit_cost)));
  return {
    range: null,
    tables: [
      buildTable<inventory.StockRow>(
        "Stok",
        [
          { header: "Obat", kind: "text", width: 32, value: (row) => medicineLabel(row.name, row.strength) },
          { header: "SKU", kind: "text", width: 11, value: (row) => row.sku },
          { header: "Kategori", kind: "text", width: 16, value: (row) => row.category_name },
          { header: "Satuan", kind: "text", width: 8, value: (row) => row.unit },
          { header: "Tersedia", kind: "qty", width: 10, value: (row) => qty(row.available_qty) },
          { header: "Stok minimum", kind: "qty", width: 10, value: (row) => qty(row.min_stock) },
          { header: "Segera kedaluwarsa", kind: "qty", width: 12, value: (row) => qty(row.expiring_qty), show: showExpired },
          { header: "Kedaluwarsa", kind: "qty", width: 12, value: (row) => qty(row.expired_qty), show: showExpired },
          { header: "Karantina", kind: "qty", width: 10, value: (row) => qty(row.quarantined_qty) },
          { header: "Kedaluwarsa terdekat", kind: "date", width: 12, value: (row) => row.nearest_expiry },
          { header: "Nilai stok", kind: "money", width: 14, value: (row) => money(row.stock_value), total: true, show: showCost },
          {
            header: "Nilai kedaluwarsa",
            kind: "money",
            width: 14,
            value: (row) => money(row.expired_value),
            total: true,
            show: showCost && showExpired,
          },
        ],
        stock,
      ),
      buildTable<inventory.BatchRow>(
        "Batch",
        [
          { header: "Obat", kind: "text", width: 32, value: (row) => medicineLabel(row.medicine_name, row.strength) },
          { header: "Batch", kind: "text", width: 14, value: (row) => row.batch_no },
          { header: "Kedaluwarsa", kind: "date", width: 12, value: (row) => row.expiry_date },
          { header: "Sisa", kind: "qty", width: 10, value: (row) => qty(row.remaining_qty) },
          { header: "Satuan", kind: "text", width: 8, value: (row) => row.unit },
          { header: "Status", kind: "text", width: 12, value: (row) => label(labels.BATCH_STATUS, row.status) },
          { header: "Supplier", kind: "text", width: 20, value: (row) => row.supplier_name },
          { header: "No. faktur", kind: "text", width: 16, value: (row) => row.purchase_invoice_no },
          { header: "Harga pokok", kind: "money", width: 12, value: (row) => money(row.unit_cost), show: showCost },
          { header: "Nilai", kind: "money", width: 14, value: batchValue, total: true, show: showCost },
        ],
        batches,
      ),
    ],
  };
}

async function movementsExport(ctx: Context, filters: FiltersOf<"STOCK_MOVEMENTS">, limit: Limit): Promise<ExportContent> {
  const range = resolveRange(ctx, filters);
  const rows = assertComplete(await inventory.listMovements(ctx.db, { ...filters, ...range, ...everything(limit) }), limit);
  const delta = (row: inventory.MovementRow) => qty(row.quantity_delta);
  const tables = [
    buildTable<inventory.MovementRow>(
      "Mutasi",
      [
        { header: "Waktu", kind: "datetime", width: 15, value: (row) => row.created_at },
        { header: "Obat", kind: "text", width: 28, value: (row) => medicineLabel(row.medicine_name, row.strength) },
        { header: "Batch", kind: "text", width: 13, value: (row) => row.batch_no },
        { header: "Kedaluwarsa", kind: "date", width: 11, value: (row) => row.expiry_date },
        { header: "Jenis", kind: "text", width: 17, value: (row) => label(labels.MOVEMENT_TYPE, row.movement_type) },
        { header: "Masuk", kind: "qty", width: 9, value: (row) => (delta(row) > 0 ? delta(row) : null) },
        { header: "Keluar", kind: "qty", width: 9, value: (row) => (delta(row) < 0 ? -delta(row) : null) },
        { header: "Satuan", kind: "text", width: 8, value: (row) => row.unit },
        { header: "Referensi", kind: "text", width: 17, value: (row) => row.reference_no },
        { header: "Petugas", kind: "text", width: 15, value: (row) => row.actor_name },
        { header: "Alasan", kind: "text", width: 22, value: (row) => row.reason },
      ],
      rows,
    ),
  ];
  // Rekap hanya bermakna bila semua jenis mutasi ikut dihitung.
  if (!filters.movementType && !filters.batchId) {
    const summary = await reports.movementSummary(ctx.db, range, filters.medicineId);
    tables.push(
      buildTable(
        "Rekap per obat",
        [
          { header: "Obat", kind: "text", width: 32, value: (row) => row.medicine_name },
          { header: "Satuan", kind: "text", width: 8, value: (row) => row.unit },
          { header: "Saldo awal", kind: "qty", width: 11, value: (row) => row.opening_qty },
          { header: "Masuk", kind: "qty", width: 11, value: (row) => row.received_qty },
          { header: "Terjual", kind: "qty", width: 11, value: (row) => row.sold_qty },
          { header: "Resep", kind: "qty", width: 11, value: (row) => row.dispensed_qty },
          { header: "Penyesuaian", kind: "qty", width: 12, value: (row) => row.adjusted_qty },
          { header: "Pembatalan", kind: "qty", width: 12, value: (row) => row.reversed_qty },
          { header: "Saldo akhir", kind: "qty", width: 11, value: (row) => row.closing_qty },
        ],
        summary.map(movementSummaryDto),
      ),
    );
  }
  return { range, tables };
}

async function purchasesExport(ctx: Context, filters: FiltersOf<"PURCHASES">, limit: Limit): Promise<ExportContent> {
  const range = resolveRange(ctx, filters);
  const filter = { ...filters, ...range };
  const invoices = assertComplete(await findInvoices(ctx.db, filter, everything(limit)), limit);
  const items = assertComplete(
    await ctx.db
      .select({ item: purchaseInvoiceItems, invoice: purchaseInvoices, supplierName: suppliers.name })
      .from(purchaseInvoiceItems)
      .innerJoin(purchaseInvoices, sql`${purchaseInvoices.id} = ${purchaseInvoiceItems.purchaseInvoiceId}`)
      .leftJoin(suppliers, sql`${suppliers.id} = ${purchaseInvoices.supplierId}`)
      .where(invoiceConditions(filter))
      .orderBy(sql`${purchaseInvoices.purchaseDate} desc`, purchaseInvoices.invoiceNo, purchaseInvoiceItems.sortOrder)
      .limit(limit.rows + 1),
    limit,
  );
  type Invoice = (typeof invoices)[number];
  type Item = (typeof items)[number];
  return {
    range,
    tables: [
      buildTable<Invoice>(
        "Faktur",
        [
          { header: "Tanggal", kind: "date", width: 11, value: ({ invoice }) => invoice.purchaseDate },
          { header: "No. faktur", kind: "text", width: 16, value: ({ invoice }) => invoice.invoiceNo },
          { header: "No. faktur supplier", kind: "text", width: 16, value: ({ invoice }) => invoice.supplierInvoiceNo },
          { header: "Supplier", kind: "text", width: 22, value: (row) => row.supplierName },
          { header: "Status", kind: "text", width: 11, value: ({ invoice }) => label(labels.INVOICE_STATUS, invoice.status) },
          { header: "Baris", kind: "int", width: 7, value: (row) => row.itemCount },
          { header: "Subtotal", kind: "money", width: 13, value: ({ invoice }) => moneyToNumber(invoice.subtotalCost), total: true },
          { header: "Diskon", kind: "money", width: 11, value: ({ invoice }) => moneyToNumber(invoice.discountAmount), total: true },
          { header: "Total", kind: "money", width: 13, value: ({ invoice }) => moneyToNumber(invoice.grandTotalCost), total: true },
          { header: "Dicatat oleh", kind: "text", width: 15, value: (row) => row.createdByName },
        ],
        invoices,
      ),
      buildTable<Item>(
        "Rincian obat",
        [
          { header: "Tanggal", kind: "date", width: 11, value: ({ invoice }) => invoice.purchaseDate },
          { header: "No. faktur", kind: "text", width: 16, value: ({ invoice }) => invoice.invoiceNo },
          { header: "Supplier", kind: "text", width: 20, value: (row) => row.supplierName },
          { header: "Status", kind: "text", width: 11, value: ({ invoice }) => label(labels.INVOICE_STATUS, invoice.status) },
          { header: "Obat", kind: "text", width: 28, value: ({ item }) => item.medicineNameSnapshot },
          { header: "Batch", kind: "text", width: 13, value: ({ item }) => item.batchNo },
          { header: "Kedaluwarsa", kind: "date", width: 11, value: ({ item }) => item.expiryDate },
          { header: "Jumlah", kind: "qty", width: 9, value: ({ item }) => qtyToNumber(item.qty) },
          { header: "Satuan", kind: "text", width: 8, value: ({ item }) => item.unitLabelSnapshot },
          { header: "Harga beli", kind: "money", width: 12, value: ({ item }) => moneyToNumber(item.unitCost) },
          { header: "Diskon", kind: "money", width: 10, value: ({ item }) => moneyToNumber(item.lineDiscount), total: true },
          { header: "Total baris", kind: "money", width: 13, value: ({ item }) => moneyToNumber(item.lineTotal), total: true },
        ],
        items,
      ),
    ],
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Resep

async function prescriptionsExport(ctx: Context, filters: FiltersOf<"PRESCRIPTIONS">, limit: Limit): Promise<ExportContent> {
  const range = resolveRange(ctx, filters);
  const rows = assertComplete(await listPrescriptions(ctx, { ...filters, ...range, ...everything(limit) }), limit);
  const byId = new Map(rows.map((row) => [row.id, row]));
  const items = assertComplete(await listItems(ctx.db, [...byId.keys()]), limit);
  type Row = (typeof rows)[number];
  type Item = (typeof items)[number];
  return {
    range,
    tables: [
      buildTable<Row>(
        "Resep",
        [
          { header: "Tanggal", kind: "date", width: 11, value: (row) => row.prescription_date },
          { header: "No. resep", kind: "text", width: 17, value: (row) => row.prescription_no },
          { header: "Pasien", kind: "text", width: 22, value: (row) => row.patient_name },
          { header: "No. RM", kind: "text", width: 11, value: (row) => row.medical_record_no },
          { header: "Dokter", kind: "text", width: 20, value: (row) => row.doctor_name },
          { header: "Jadwal", kind: "text", width: 9, value: (row) => label(labels.REPEAT_SCHEDULE, row.repeat_schedule) },
          { header: "Periode mulai", kind: "date", width: 11, value: (row) => row.period_start },
          { header: "Periode akhir", kind: "date", width: 11, value: (row) => row.period_end },
          { header: "Berlaku sampai", kind: "date", width: 11, value: (row) => row.valid_until },
          { header: "Status", kind: "text", width: 18, value: (row) => label(labels.PRESCRIPTION_STATUS, row.status) },
          { header: "Lanjutan dari", kind: "text", width: 17, value: (row) => row.parent_prescription_no },
        ],
        rows,
      ),
      buildTable<Item>(
        "Obat resep",
        [
          { header: "No. resep", kind: "text", width: 17, value: (row) => byId.get(row.prescription_id)!.prescription_no },
          { header: "Pasien", kind: "text", width: 22, value: (row) => byId.get(row.prescription_id)!.patient_name },
          { header: "Obat", kind: "text", width: 28, value: (row) => row.medicine_name_snapshot },
          { header: "Aturan pakai", kind: "text", width: 28, value: (row) => row.dosage_instruction },
          { header: "Diresepkan", kind: "qty", width: 11, value: (row) => qty(row.quantity_prescribed) },
          { header: "Diserahkan", kind: "qty", width: 11, value: (row) => qty(row.quantity_dispensed) },
          { header: "Sisa", kind: "qty", width: 9, value: (row) => qty(row.quantity_remaining) },
          { header: "Satuan", kind: "text", width: 8, value: (row) => row.unit_label_snapshot },
        ],
        items,
      ),
    ],
  };
}

// ---------------------------------------------------------------------------------------------------------------------

export const TITLES: Record<ExportType, string> = {
  SALES: "Laporan Penjualan",
  SALE_ITEMS: "Rincian Obat Terjual",
  PROFIT: "Laporan Laba",
  STOCK: "Laporan Stok",
  STOCK_MOVEMENTS: "Mutasi Stok",
  PURCHASES: "Laporan Pembelian",
  PRESCRIPTIONS: "Laporan Resep",
};

/** Hak membaca data yang diekspor, di samping `reports.export`. */
export function mayExport(ctx: Context, type: ExportType): boolean {
  switch (type) {
    case "SALES":
    case "SALE_ITEMS":
      return can(ctx, "sales.read");
    case "PROFIT":
      return can(ctx, "reports.finance.read");
    case "STOCK":
    case "STOCK_MOVEMENTS":
      return can(ctx, "inventory.read");
    case "PURCHASES":
      return can(ctx, "purchases.read");
    case "PRESCRIPTIONS":
      return can(ctx, "prescriptions.read.all") || can(ctx, "prescriptions.read.own");
  }
}

export function assertMayExport(ctx: Context, type: ExportType) {
  if (!can(ctx, "reports.export") || !mayExport(ctx, type)) {
    throw new AppError("FORBIDDEN", "Anda tidak memiliki izin untuk mengekspor data ini.");
  }
}

export function collect(ctx: Context, input: CreateExportInput, limit: Limit): Promise<ExportContent> {
  switch (input.type) {
    case "SALES":
      return salesExport(ctx, input.filters, limit);
    case "SALE_ITEMS":
      return saleItemsExport(ctx, input.filters, limit);
    case "PROFIT":
      return profitExport(ctx, input.filters);
    case "STOCK":
      return stockExport(ctx, input.filters, limit);
    case "STOCK_MOVEMENTS":
      return movementsExport(ctx, input.filters, limit);
    case "PURCHASES":
      return purchasesExport(ctx, input.filters, limit);
    case "PRESCRIPTIONS":
      return prescriptionsExport(ctx, input.filters, limit);
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Keterangan saringan

const dateLabel = (date: string) => date.split("-").reverse().join("/");

const LOOKUPS = {
  medicineId: ["Obat", sql`select concat_ws(' ', name, strength) as text from medicines where id = `],
  patientId: ["Pasien", sql`select concat(name, ' (', medical_record_no, ')') as text from patients where id = `],
  doctorId: ["Dokter", sql`select name as text from doctors where id = `],
  cashierId: ["Kasir", sql`select display_name as text from users where id = `],
  supplierId: ["Supplier", sql`select name as text from suppliers where id = `],
  prescriptionId: ["Resep", sql`select prescription_no as text from prescriptions where id = `],
  categoryId: ["Kategori", sql`select name as text from medicine_categories where id = `],
  batchId: ["Batch", sql`select coalesce(batch_no, 'tanpa nomor') as text from inventory_batches where id = `],
} as const;

const CODES: Record<string, [string, Record<string, string>]> = {
  saleType: ["Jenis", labels.SALE_TYPE],
  paymentMethod: ["Pembayaran", labels.PAYMENT_METHOD],
  movementType: ["Jenis mutasi", labels.MOVEMENT_TYPE],
  availability: ["Ketersediaan", labels.AVAILABILITY],
  expiry: ["Kedaluwarsa", labels.EXPIRY],
  repeatSchedule: ["Jadwal", labels.REPEAT_SCHEDULE],
  orderType: ["Golongan", { ...labels.ORDER_TYPE, NONE: "Belum ditetapkan" }],
};
const TEXTS: Record<string, string> = { search: "Kata kunci", receiptNo: "No. struk" };
const DATES: Record<string, string> = { periodEndFrom: "Periode berakhir dari", periodEndTo: "Periode berakhir sampai" };
const STATUS = { ...labels.SALE_STATUS, ...labels.INVOICE_STATUS, ...labels.PRESCRIPTION_STATUS };

/** Pembaca berkas harus bisa mengetahui data apa yang sudah disaring keluar. */
export async function describe(ctx: Context, input: CreateExportInput, range: DateRange | null): Promise<string[]> {
  const parts: string[] = [];
  for (const [key, value] of Object.entries(input.filters)) {
    if (value === undefined || value === "ALL" || value === "") continue;
    const text = String(value);
    if (key in LOOKUPS) {
      const [name, query] = LOOKUPS[key as keyof typeof LOOKUPS];
      const found = await ctx.db.execute<{ text: string }>(sql`${query} ${text}`);
      parts.push(`${name}: ${found.rows[0]?.text ?? "tidak ditemukan"}`);
    } else if (key in CODES) {
      parts.push(`${CODES[key]![0]}: ${label(CODES[key]![1], text)}`);
    } else if (key === "status") {
      parts.push(`Status: ${label(STATUS, text)}`);
    } else if (key in TEXTS) {
      parts.push(`${TEXTS[key]}: ${text}`);
    } else if (key in DATES) {
      parts.push(`${DATES[key]} ${dateLabel(text)}`);
    } else if (key === "needsContinuation" && value === true) {
      parts.push("Belum ada resep lanjutan");
    }
  }
  return [
    range ? `Periode ${dateLabel(range.dateFrom)} – ${dateLabel(range.dateTo)}` : `Keadaan per ${dateLabel(ctx.today)}`,
    ...(parts.length > 0 ? [`Saringan: ${parts.join(" · ")}`] : []),
  ];
}
