import React, { useCallback, useState } from "react";
import { Archive, ArchiveRestore, Pencil, Tag } from "lucide-react";
import { useCan, useQuery } from "../../hooks/useApp";
import { archiveMedicine, getMedicine, getPricing, listPriceHistory, restoreMedicine } from "../../services";
import { formatDateWIB, formatTimestampWIB } from "../../utils/dates";
import { formatPercent, formatQty, formatRupiah } from "../../utils/format";
import { ORDER_TYPES } from "../../utils/labels";
import { notify, notifyResult } from "../../utils/notify";
import { ConfirmDialog, Facts, QueryView, Section, medicineLabel } from "../common";
import { Button, Drawer } from "../ui";
import { ConversionsModal } from "./ConversionsModal";
import { MedicineFormModal } from "./MedicineFormModal";
import { PricingModal } from "./PricingModal";
import { BatchList } from "./StockViews";

const markupLabel = ({ markup_mode: mode, markup_value: value }) => (mode === "PERCENT" ? formatPercent(value) : formatRupiah(value));

export function MedicineDrawer({ id, onClose, onChanged }) {
  const allow = useCan();
  const [dialog, setDialog] = useState("");
  const canSeePricing = allow("pricing.read");
  const loadMedicine = useCallback(() => getMedicine(id), [id]);
  const loadPricing = useCallback(() => getPricing(id), [id]);
  const loadHistory = useCallback(() => listPriceHistory(id, { pageSize: 10 }), [id]);
  const medicine = useQuery(loadMedicine, { keepPrevious: false });
  const pricing = useQuery(canSeePricing ? loadPricing : null, { keepPrevious: false });
  const history = useQuery(dialog === "history" ? loadHistory : null);
  const data = medicine.data;
  const close = () => setDialog("");
  const refresh = () => {
    medicine.reload();
    if (canSeePricing) pricing.reload();
    onChanged();
  };

  return (
    <>
      <Drawer
        open
        onClose={onClose}
        title={data ? medicineLabel(data) : "Obat"}
        subtitle={data && [data.category_name, data.dosage_form].filter(Boolean).join(" · ")}
        widthClass="md:max-w-[600px]"
        footer={
          data && (
            <>
              {allow("medicines.archive") &&
                (data.is_active ? (
                  <Button variant="soft" write onClick={() => setDialog("archive")}>
                    <Archive className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
                    Arsipkan
                  </Button>
                ) : (
                  <Button variant="soft" write onClick={async () => notifyResult(await restoreMedicine(id), `${data.name} kembali aktif.`) && refresh()}>
                    <ArchiveRestore className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
                    Pulihkan
                  </Button>
                ))}
              {allow("medicines.update") && (
                <Button variant="secondary" write onClick={() => setDialog("edit")}>
                  <Pencil className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
                  Ubah
                </Button>
              )}
              {allow("pricing.manage") && pricing.data && (
                <Button write onClick={() => setDialog("pricing")}>
                  <Tag className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
                  Atur harga
                </Button>
              )}
            </>
          )
        }
      >
        <QueryView query={medicine}>
          {(detail) => (
            <div className="space-y-7">
              <Section title="Stok">
                <Facts
                  items={[
                    ["Bisa dijual", formatQty(detail.stock_qty, detail.unit)],
                    ["Batas menipis", formatQty(detail.min_stock, detail.unit)],
                    ...("expired_qty" in detail
                      ? [
                          ["Kedaluwarsa", formatQty(detail.expired_qty, detail.unit)],
                          ["Karantina", formatQty(detail.quarantined_qty, detail.unit)],
                          ["Kedaluwarsa terdekat", formatDateWIB(detail.nearest_expiry)],
                        ]
                      : []),
                  ]}
                />
              </Section>

              {canSeePricing ? (
                <Section
                  title="Harga"
                  action={
                    <Button variant="ghost" size="sm" onClick={() => setDialog(dialog === "history" ? "" : "history")}>
                      {dialog === "history" ? "Tutup riwayat" : "Riwayat harga"}
                    </Button>
                  }
                >
                  <QueryView query={pricing}>
                    {({ current, last_purchase: lastPurchase }) => (
                      <>
                        <Facts
                          items={[
                            ["Harga jual", formatRupiah(current?.selling_price)],
                            ["Harga beli dasar", formatRupiah(current?.purchase_cost)],
                            ["Markup", current ? markupLabel(current) : "-"],
                            ...(current && "profit_per_unit" in current
                              ? [
                                  [`Laba per ${detail.unit}`, formatRupiah(current.profit_per_unit)],
                                  ["Margin", formatPercent(current.gross_margin_percent)],
                                ]
                              : []),
                            [
                              "Pembelian terakhir",
                              lastPurchase ? `${formatRupiah(lastPurchase.unit_cost)}, ${formatDateWIB(lastPurchase.purchase_date)}` : "-",
                            ],
                          ]}
                        />
                        {!current && <p className="text-[13px] text-[#A85010]">Obat belum bisa dijual sampai harganya diatur.</p>}
                      </>
                    )}
                  </QueryView>
                  {dialog === "history" && (
                    <QueryView query={history} isEmpty={history.data?.length === 0} empty={<p className="text-[13px] text-[#5C5C60]">Belum ada riwayat harga.</p>}>
                      {(rows) => (
                        <ul className="rounded-[18px] border border-[#EFEFEF] divide-y divide-[#EFEFEF]">
                          {rows.map((price) => (
                            <li key={price.id} className="px-4 py-3 flex justify-between gap-3 text-[13px]">
                              <span className="min-w-0">
                                <span className="block font-mono text-[12.5px]">{formatTimestampWIB(price.effective_from)}</span>
                                <span className="block text-[12px] text-[#5C5C60]">{price.created_by_name ?? "-"}</span>
                              </span>
                              <span className="text-right font-mono tabular-nums">
                                <span className="block font-semibold">{formatRupiah(price.selling_price)}</span>
                                <span className="block text-[12px] text-[#5C5C60]">
                                  dari {formatRupiah(price.purchase_cost)} + {markupLabel(price)}
                                </span>
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </QueryView>
                  )}
                </Section>
              ) : (
                "selling_price" in detail && (
                  <Section title="Harga">
                    <Facts items={[["Harga jual", detail.selling_price === null ? "Belum diatur" : formatRupiah(detail.selling_price)]]} />
                  </Section>
                )
              )}

              <Section
                title="Satuan"
                action={
                  allow("medicines.update") && (
                    <Button variant="ghost" size="sm" write onClick={() => setDialog("conversions")}>
                      Atur konversi
                    </Button>
                  )
                }
              >
                <Facts
                  items={[
                    ["Satuan stok", detail.unit],
                    ...detail.conversions.map((item) => [`1 ${item.unit_name}`, formatQty(item.to_base_factor, detail.unit)]),
                  ]}
                />
              </Section>

              <Section title="Identitas">
                <Facts
                  items={[
                    ["Nama generik", detail.generic_name || "-"],
                    ["Merek", detail.brand_name || "-"],
                    ...(allow("purchase_orders.read") ? [["Golongan surat pesanan", ORDER_TYPES[detail.purchase_order_type] ?? "Belum ditetapkan"]] : []),
                    ["SKU", detail.sku || "-"],
                    ["Barcode", detail.barcode || "-"],
                  ]}
                />
              </Section>

              {allow("inventory.read") && (
                <Section title="Batch">
                  <BatchList medicineId={id} onChanged={refresh} />
                </Section>
              )}
            </div>
          )}
        </QueryView>
      </Drawer>

      {data && dialog === "edit" && <MedicineFormModal medicine={data} onClose={close} onSaved={refresh} />}
      {data && dialog === "conversions" && <ConversionsModal medicine={data} onClose={close} onSaved={refresh} />}
      {data && dialog === "pricing" && <PricingModal medicine={data} pricing={pricing.data} onClose={close} onSaved={refresh} />}
      <ConfirmDialog
        open={dialog === "archive"}
        onClose={close}
        title="Arsipkan obat"
        confirmLabel="Arsipkan"
        action={() => archiveMedicine(id)}
        onDone={() => {
          notify(`${data.name} diarsipkan.`, "info");
          refresh();
        }}
      >
        {data?.name} tidak akan muncul lagi di kasir, resep, dan faktur. Transaksi lamanya tetap tersimpan. Obat yang
        masih punya stok tidak bisa diarsipkan.
      </ConfirmDialog>
    </>
  );
}
