import type pg from "pg";

/** Angka yang harus sama persis antara database asal dan hasil restore. */
export interface DatabaseFacts {
  schema_version: number;
  tables: Record<string, number>;
  totals: Record<string, string>;
  /** Jumlah pelanggaran aturan data; semuanya harus 0. */
  violations: Record<string, number>;
}

const TOTALS = `
  select
    (select coalesce(sum(grand_total), 0) from sales where status = 'PAID') as paid_sales,
    (select coalesce(sum(line_total), 0) from sale_items) as sale_items,
    (select coalesce(sum(remaining_qty), 0) from inventory_batches) as stock_on_hand,
    (select coalesce(sum(quantity_delta), 0) from stock_movements) as stock_ledger,
    (select coalesce(sum(quantity_dispensed), 0) from prescription_items) as prescription_dispensed
`;

const VIOLATIONS = `
  select
    (select count(*) from inventory_batches b
      left join (select batch_id, sum(quantity_delta) as qty from stock_movements group by batch_id) l on l.batch_id = b.id
      where b.remaining_qty <> coalesce(l.qty, 0))::int as stock_off_ledger,
    (select count(*) from prescription_items i
      left join (
        select di.prescription_item_id, sum(di.qty_dispensed) as qty
        from dispensing_event_items di join dispensing_events e on e.id = di.dispensing_event_id
        where e.status = 'COMPLETED' group by di.prescription_item_id
      ) d on d.prescription_item_id = i.id
      where i.quantity_dispensed <> coalesce(d.qty, 0))::int as prescriptions_off_dispensing,
    (select count(*) from sales s
      left join (select sale_id, sum(line_total) as total from sale_items group by sale_id) i on i.sale_id = s.id
      where s.subtotal <> coalesce(i.total, 0))::int as sales_off_items
`;

const ORDER_VIOLATIONS = `
  select count(*)::int as orders_off_receipts from purchase_order_items o
    left join (
      select i.purchase_order_item_id, sum(i.base_qty) as qty
      from purchase_invoice_items i join purchase_invoices p on p.id = i.purchase_invoice_id
      where p.status = 'POSTED' group by i.purchase_order_item_id
    ) r on r.purchase_order_item_id = o.id
    where o.received_base_qty <> coalesce(r.qty, 0)
`;

export async function databaseFacts(client: pg.ClientBase): Promise<DatabaseFacts> {
  const version = await client.query<{ version: string }>(
    "select coalesce(max(created_at), 0)::text as version from drizzle.__drizzle_migrations",
  );
  const names = await client.query<{ name: string }>(
    "select tablename as name from pg_tables where schemaname = 'public' order by tablename",
  );
  const tables: Record<string, number> = {};
  for (const { name } of names.rows) {
    const count = await client.query<{ n: string }>(`select count(*) as n from public."${name.replaceAll('"', '""')}"`);
    tables[name] = Number(count.rows[0]!.n);
  }
  const totals = await client.query<Record<string, string>>(TOTALS);
  return {
    schema_version: Number(version.rows[0]!.version),
    tables,
    totals: totals.rows[0]!,
    violations: await countViolations(client),
  };
}

export async function countViolations(client: Pick<pg.ClientBase, "query">): Promise<Record<string, number>> {
  const result = await client.query<Record<string, number>>(VIOLATIONS);
  // Backup dari sebelum migration 0004 diperiksa apa adanya, sebelum dinaikkan ke versi ini: tabelnya belum ada.
  const orders = await client.query("select 1 where to_regclass('public.purchase_order_items') is not null");
  if (orders.rowCount === 0) return result.rows[0]!;
  return { ...result.rows[0]!, ...(await client.query<Record<string, number>>(ORDER_VIOLATIONS)).rows[0]! };
}
