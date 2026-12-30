import React, { useCallback, useState } from "react";
import { FileText, PackagePlus, Pencil, TriangleAlert } from "lucide-react";
import { useCan, useQuery } from "../../hooks/useApp";
import { changePurchaseOrder, listOrderHistory } from "../../services";
import { AUDIT_ACTIONS } from "../../utils/audit";
import { formatDateWIB, formatTimestampWIB } from "../../utils/dates";
import { formatQty, inOrderUnit } from "../../utils/format";
import { ORDER_SOURCES, ORDER_TYPES, PURCHASE_STATUS } from "../../utils/labels";
import { notify } from "../../utils/notify";
import { navigate } from "../../utils/router";
import { ConfirmDialog, DataList, Facts, Notice, QueryView, Section } from "../common";
import { DocumentDialog } from "../documents/DocumentDialog";
import { Button, Card, StatusBadge } from "../ui";
import { OrderAttachments } from "./OrderAttachments";
import { OrderStatusBadge } from "./OrderList";

const mono = (text) => <span className="font-mono text-[13px] tabular-nums">{text}</span>;
const signed = (at, name) => [formatTimestampWIB(at), name].filter(Boolean).join(", ");

const ITEM_COLUMNS = [
  {
    key: "name",
    header: "Obat",
    mobile: "title",
    render: (item) => (
      <span className="block">
        <span className="block font-semibold">{item.medicine_name}</span>
        <span className="block text-[12px] text-[#5C5C60]">{[item.active_substance, item.dosage_form, item.strength, item.notes].filter(Boolean).join(" · ")}</span>
      </span>
    ),
  },
  {
    key: "qty",
    header: "Dipesan",
    align: "right",
    render: (item) => (
      <>
        {mono(formatQty(item.qty, item.unit))}
        {item.to_base_factor !== 1 && <span className="block font-mono text-[12px] text-[#5C5C60]">{formatQty(item.base_qty, item.base_unit)}</span>}
      </>
    ),
  },
  { key: "received", header: "Diterima", align: "right", render: (item) => mono(inOrderUnit(item, item.received_base_qty)) },
  { key: "remaining", header: "Sisa", align: "right", render: (item) => mono(inOrderUnit(item, item.remaining_base_qty)) },
];

/** Keterangan langkah berikutnya untuk setiap status. */
function NextStep({ order, isManual }) {
  if (order.status === "CANCELLED") {
    return (
      <Notice tone="danger" title="Surat dibatalkan">
        {order.cancel_reason} ({signed(order.cancelled_at, order.cancelled_by_name)})
      </Notice>
    );
  }
  if (order.status === "RECORDED") {
    return (
      <Notice tone="warning">
        Catatan surat manual tersimpan. Setelah surat dikirim ke PBF, tekan Tandai sudah dipesan.
      </Notice>
    );
  }
  if (order.status === "DRAFT") return <Notice tone="warning">Cetakan surat ini masih bertanda DRAFT. Tekan Tandai sudah dipesan untuk mengesahkannya, lalu cetak, tanda tangani, dan kirim ke PBF.</Notice>;
  if (order.status === "IN_REVIEW") return <Notice tone="warning">Isi surat terkunci dan menunggu pengesahan apoteker.</Notice>;
  if (order.status === "APPROVED") return <Notice>Cetak, tanda tangani, dan stempel suratnya. Setelah dikirim ke PBF, tandai sudah dipesan.</Notice>;
  if (order.status === "VERIFIED") return <Notice>Catatan sudah cocok dengan surat aslinya. Setelah surat dikirim ke PBF, tandai sudah dipesan.</Notice>;
  if (order.status === "RECEIVED") return <Notice tone="success">Semua barang di surat ini sudah diterima lewat faktur pembelian.</Notice>;
  return <Notice>Menunggu barang{isManual ? "" : " dari PBF"}. Catat yang datang lewat faktur; stok bertambah saat faktur diposting.</Notice>;
}

/** Langkah yang tersedia, sesuai aturan di server: [tombol utama, tombol lain]. */
function actionsFor(order, allow) {
  const { status, revision } = order;
  const canCreate = allow("purchase_orders.create");
  const canApprove = allow("purchase_orders.approve");
  const isPending = ["DRAFT", "IN_REVIEW", "RECORDED"].includes(status);
  const isIssued = ["APPROVED", "VERIFIED", "ORDERED"].includes(status);
  return {
    edit: canCreate && ["DRAFT", "RECORDED"].includes(status),
    submit: false,
    return: false,
    approve: false,
    order: isPending ? canApprove : canCreate && ["APPROVED", "VERIFIED"].includes(status),
    revise: canApprove && isIssued && order.receipts.length === 0,
    cancel:
      ((isPending && (canCreate || canApprove) && (revision === 0 || canApprove)) || (isIssued && canApprove)) &&
      order.receipts.every((receipt) => receipt.invoice_status === "VOIDED"),
    invoice: allow("purchases.create") && ["ORDERED", "PARTIALLY_RECEIVED"].includes(status),
  };
}

function dialogFor(action, { order, isManual }) {
  const no = order.order_no;
  return {
    submit: {
      title: "Ajukan untuk disahkan",
      confirmLabel: "Ajukan",
      children: "Isi surat terkunci sampai disahkan atau dikembalikan ke draf.",
      done: `${no} diajukan.`,
    },
    return: {
      title: "Kembalikan ke draf",
      confirmLabel: "Kembalikan",
      reasonLabel: "Yang perlu diperbaiki",
      children: "Surat bisa diubah lagi, lalu diajukan ulang.",
      done: `${no} dikembalikan ke draf.`,
    },
    approve: isManual
      ? {
          title: "Verifikasi surat manual",
          confirmLabel: "Sudah cocok, verifikasi",
          children: "Nomor, tanggal, PBF, obat, dan jumlahnya sudah dicocokkan dengan lampiran surat asli. Stok tidak berubah.",
          done: `${no} terverifikasi.`,
        }
      : {
          title: "Sahkan surat pesanan",
          confirmLabel: "Sahkan",
          children: "Isi surat, identitas apotek, dan data PBF disimpan apa adanya dan tidak bisa diubah lagi kecuali lewat revisi. Stok tidak berubah.",
          done: `${no} disahkan.`,
        },
    order: {
      title: "Tandai sudah dipesan",
      ...(!isManual && ["DRAFT", "IN_REVIEW"].includes(order.status)
        ? {
            confirmLabel: "Sahkan dan tandai dipesan",
            children: "Surat ini disahkan atas nama Anda. Isinya, identitas apotek, dan data PBF hanya bisa diubah lagi lewat revisi. Cetak dan kirim suratnya sesudah ini.",
          }
        : {
            confirmLabel: "Sudah dikirim ke PBF",
            children: "Pakai setelah surat bertanda tangan benar-benar dikirim ke PBF. Sesudah ini barangnya bisa dicatat lewat faktur.",
          }),
      done: `${no} ditandai sudah dipesan.`,
    },
    revise: {
      title: "Buat revisi",
      confirmLabel: "Buat revisi",
      reasonLabel: "Alasan revisi",
      children: `Surat dibuka lagi sebagai revisi ${order.revision + 1} dan harus ${isManual ? "diverifikasi" : "disahkan"} ulang. Isi yang lama tetap tersimpan dan tidak berlaku lagi.`,
      done: `Revisi ${order.revision + 1} dibuka.`,
    },
    cancel: {
      title: "Batalkan surat pesanan",
      confirmLabel: "Batalkan surat",
      danger: true,
      reasonLabel: "Alasan pembatalan",
      children: "Surat tetap tersimpan dengan status dibatalkan. Bila sudah dikirim, beri tahu PBF secara terpisah.",
      done: `${no} dibatalkan.`,
    },
  }[action];
}

export function OrderDetail({ order, onChanged }) {
  const allow = useCan();
  const [dialog, setDialog] = useState("");
  const isManual = order.source === "MANUAL";
  const can = actionsFor(order, allow);
  const { done, ...confirm } = dialogFor(dialog, { order, isManual }) ?? {};
  const needsOriginal = isManual && order.attachments.length === 0;
  const isSample = order.status !== "CANCELLED" && order.revisions.some((item) => item.revision === order.revision && item.is_sample);
  /** Revisi yang sedang berjalan lebih dulu, lalu yang pernah disahkan. */
  const revisions = [...new Set([order.revision, ...order.revisions.map((item) => item.revision).sort((a, b) => b - a)])];

  return (
    <div className="space-y-4">
      <NextStep order={order} isManual={isManual} />
      {isSample && (
        <Notice tone="warning" icon={TriangleAlert} title="Surat ini bertanda SAMPLE">
          Identitas apotek dan format surat belum diperiksa apoteker penanggung jawab saat surat ini disahkan.
          {can.revise && " Setelah diperiksa lewat Format surat, revisi surat ini supaya terbit tanpa tanda itu."}
        </Notice>
      )}

      <Card className="p-5 lg:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <Facts
            items={[
              ["Jenis", ORDER_TYPES[order.order_type]],
              ["Sumber", ORDER_SOURCES[order.source]],
              ["PBF", order.supplier_name],
              ["Tanggal surat", formatDateWIB(order.order_date)],
              ...(order.revision > 0 ? [["Revisi", order.revision]] : []),
              ["Dibuat", signed(order.created_at, order.created_by_name)],
              ...(order.approved_at ? [[isManual ? "Diverifikasi" : "Disahkan", signed(order.approved_at, order.approved_by_name)]] : []),
              ...(order.ordered_at ? [["Dipesan", signed(order.ordered_at, order.ordered_by_name)]] : []),
              ...(order.notes ? [["Catatan", order.notes]] : []),
            ]}
          />
          <OrderStatusBadge status={order.status} />
        </div>
      </Card>

      <DataList query={{ data: order.items }} columns={ITEM_COLUMNS} minWidth={560} />

      <div className="flex flex-wrap items-center justify-end gap-2">
        {can.cancel && (
          <Button variant="danger" write onClick={() => setDialog("cancel")}>
            Batalkan surat
          </Button>
        )}
        {can.revise && (
          <Button variant="secondary" write onClick={() => setDialog("revise")}>
            Revisi
          </Button>
        )}
        {can.return && (
          <Button variant="secondary" write onClick={() => setDialog("return")}>
            Kembalikan ke draf
          </Button>
        )}
        {can.edit && (
          <Button variant="secondary" write onClick={() => navigate(`pembelian/surat/${order.id}/ubah`)}>
            <Pencil className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
            Ubah
          </Button>
        )}
        {!isManual && (
          <Button variant="secondary" onClick={() => setDialog("letter")}>
            <FileText className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
            Lihat surat
          </Button>
        )}
        {can.submit && (
          <Button write onClick={() => setDialog("submit")}>
            Ajukan
          </Button>
        )}
        {can.approve && (
          <Button write disabled={needsOriginal} onClick={() => setDialog("approve")}>
            {isManual ? "Verifikasi" : "Sahkan"}
          </Button>
        )}
        {can.order && (
          <Button write onClick={() => setDialog("order")}>
            Tandai sudah dipesan
          </Button>
        )}
        {can.invoice && (
          <Button write onClick={() => navigate(`pembelian/baru/surat/${order.id}`)}>
            <PackagePlus className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
            Catat barang datang
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        <OrderAttachments order={order} onChanged={onChanged} />
        <Card className="p-5 lg:p-6">
          <Receipts order={order} />
        </Card>
      </div>
      <Card className="p-5 lg:p-6">
        {/* Lampiran menambah riwayat tanpa menaikkan versi surat. */}
        <History key={`${order.version}/${order.attachments.length}`} id={order.id} />
      </Card>

      <ConfirmDialog
        key={dialog}
        {...confirm}
        open={Boolean(confirm.title)}
        onClose={() => setDialog("")}
        action={(reason) => changePurchaseOrder(order.id, dialog, { expectedVersion: order.version, ...(reason ? { reason } : {}) })}
        onDone={() => {
          notify(done);
          onChanged();
        }}
      />
      {dialog === "letter" && (
        <DocumentDialog
          documents={revisions.map((revision) => ({
            type: "ORDER_LETTER",
            id: `${order.id}/${revision}`,
            label: revision === 0 ? "Surat awal" : `Revisi ${revision}`,
          }))}
          title={order.order_no}
          subtitle={`${ORDER_TYPES[order.order_type]}, ${order.supplier_name}`}
          onClose={() => setDialog("")}
        />
      )}
    </div>
  );
}

/** Faktur yang memenuhi surat ini, termasuk yang masih draf atau sudah dibatalkan. */
function Receipts({ order }) {
  const canOpen = useCan()("purchases.read");
  const invoices = [...new Set(order.receipts.map((receipt) => receipt.invoice_id))].map((id) => order.receipts.filter((receipt) => receipt.invoice_id === id));
  return (
    <Section title="Faktur penerimaan">
      {invoices.length === 0 ? (
        <p className="text-[13px] text-[#5C5C60]">Belum ada faktur yang ditautkan ke surat ini.</p>
      ) : (
        <ul className="divide-y divide-[#EFEFEF]">
          {invoices.map((lines) => {
            const [invoice] = lines;
            const status = PURCHASE_STATUS[invoice.invoice_status];
            const no = <span className="font-mono text-[13px] font-medium break-all">{invoice.invoice_no}</span>;
            return (
              <li key={invoice.invoice_id} className="py-3 first:pt-0 last:pb-0 space-y-1.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    {canOpen ? (
                      <button type="button" className="tap-clean min-h-11 md:min-h-0 text-left underline underline-offset-4 cursor-pointer" onClick={() => navigate(`pembelian/${invoice.invoice_id}`)}>
                        {no}
                      </button>
                    ) : (
                      no
                    )}
                    <div className="text-[12.5px] text-[#5C5C60]">
                      {[formatDateWIB(invoice.purchase_date), invoice.supplier_invoice_no].filter(Boolean).join(" · ")}
                    </div>
                  </div>
                  <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
                </div>
                <ul className="text-[13px] space-y-1">
                  {lines.map((line, index) => (
                    <li key={index} className="flex justify-between gap-3">
                      <span className="min-w-0 break-words">{line.medicine_name}</span>
                      <span className="font-mono tabular-nums whitespace-nowrap">{formatQty(line.qty, line.unit)}</span>
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}

function History({ id }) {
  const load = useCallback(() => listOrderHistory(id), [id]);
  const history = useQuery(load);
  return (
    <Section title="Riwayat perubahan">
      <QueryView query={history}>
        {(rows) => (
          <ol className="space-y-3">
            {rows.map((row) => (
              <li key={row.id} className="grid sm:grid-cols-[185px_1fr] gap-x-4 gap-y-0.5 text-[13px]">
                <span className="font-mono text-[12.5px] text-[#5C5C60]">{formatTimestampWIB(row.created_at)}</span>
                <div className="min-w-0 break-words">
                  <span className="font-medium">{AUDIT_ACTIONS[row.action] ?? row.action}</span>
                  <span className="text-[#5C5C60]"> oleh {row.actor_name ?? "Sistem"}</span>
                  {(row.invoice_no || row.file_name) && <span className="block text-[#5C5C60]">{row.invoice_no ?? row.file_name}</span>}
                  {row.reason && <span className="block text-[#5C5C60]">Alasan: {row.reason}</span>}
                </div>
              </li>
            ))}
          </ol>
        )}
      </QueryView>
    </Section>
  );
}
