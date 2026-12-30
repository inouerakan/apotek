import React, { useCallback, useRef, useState } from "react";
import { Copy, FileDown, Printer } from "lucide-react";
import { useCan, useQuery } from "../../hooks/useApp";
import { downloadDocument, getDocument, recordPrint } from "../../services";
import { copyText, saveFile } from "../../utils/files";
import { notify, notifyResult } from "../../utils/notify";
import { canPrint, printDocument } from "../../utils/print";
import { QueryView, Skeleton } from "../common";
import { Button, Modal, SegmentedControl } from "../ui";
import { ApographDocument, PrescriptionDocument, ReceiptDocument, apographText } from "./documents";
import { OrderLetter } from "./OrderLetter";

const ORDER_LETTER = {
  label: "Surat pesanan",
  permission: "purchase_orders.read",
  View: OrderLetter,
  paper: (letter) => `A4 ${letter.orientation}`,
  maxWidth: "max-w-5xl",
  scrolls: true,
  countsPrints: false,
};

const TYPES = {
  RECEIPT: { label: "Struk", permission: "sales.read", View: ReceiptDocument, paper: (data) => data.pharmacy.receipt_paper_width },
  APOGRAPH: { label: "Salinan resep", permission: "dispensing.read", View: ApographDocument, paper: () => "A4", toText: apographText },
  PRESCRIPTION: {
    label: "Surat resep",
    permission: ["prescriptions.read.all", "prescriptions.read.own"],
    View: PrescriptionDocument,
    paper: () => "A4",
  },
  ORDER_LETTER,
  ORDER_SAMPLE: ORDER_LETTER,
};

/**
 * Pratinjau, cetak, dan PDF untuk satu atau beberapa dokumen dari kejadian yang sama.
 * documents: [{ type, id, label? }] dengan `type` dari TYPES. Yang tidak boleh dibaca pengguna dilewati.
 */
export function DocumentDialog({ documents, onClose, ...props }) {
  const allow = useCan();
  const readable = (documents ?? []).filter(({ type, id }) => id && allow(TYPES[type].permission));
  if (readable.length === 0) return null;
  return <DialogBody key={readable.map(({ id }) => id).join()} documents={readable} onClose={onClose} {...props} />;
}

function DialogBody({ documents, onClose, title, subtitle, banner, actions, closeLabel = "Tutup", sequential = false }) {
  const [index, setIndex] = useState(0);
  const { type, id } = documents[index];
  const { View, paper, toText, label, maxWidth = "max-w-2xl", scrolls = false, countsPrints = true } = TYPES[type];
  const isLast = index >= documents.length - 1;
  const nextLabel = !isLast ? (documents[index + 1].label ?? TYPES[documents[index + 1].type].label) : null;
  const viewRef = useRef(null);
  const [busy, setBusy] = useState("");
  const load = useCallback(() => getDocument(type, id), [type, id]);
  const query = useQuery(load, { keepPrevious: false });
  const ready = query.data !== null;

  async function run(name, action) {
    setBusy(name);
    await action();
    setBusy("");
  }

  async function finish() {
    if (!countsPrints) return;
    const recorded = await recordPrint(type, id);
    if (recorded.ok) await query.reload();
    else notify("Dokumen dibuat, tetapi pencetakannya belum tercatat di server.", "error");
  }

  const print = () =>
    run("print", async () => {
      await printDocument(viewRef.current, paper(query.data));
      await finish();
    });

  const savePdf = () =>
    run("pdf", async () => {
      const result = await downloadDocument(type, id);
      if (!notifyResult(result)) return;
      try {
        if (await saveFile(result.data.blob, result.data.fileName)) await finish();
      } catch {
        notify("Berkas PDF tidak bisa disimpan di lokasi itu.", "error");
      }
    });

  const copy = async () => {
    if (await copyText(toText(query.data))) notify("Salinan resep disalin.");
    else notify("Teks tidak bisa disalin di perangkat ini.", "error");
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={title ?? label}
      subtitle={subtitle}
      maxWidth={maxWidth}
      footer={
        <div className="w-full flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {canPrint() && (
              <Button onClick={print} loading={busy === "print"} disabled={!ready || Boolean(busy)}>
                <Printer className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
                Cetak
              </Button>
            )}
            <Button variant="secondary" onClick={savePdf} loading={busy === "pdf"} disabled={!ready || Boolean(busy)}>
              <FileDown className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
              PDF
            </Button>
            {toText && (
              <Button variant="soft" onClick={copy} disabled={!ready}>
                <Copy className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
                Salin
              </Button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {actions}
            {sequential && !isLast ? (
              <Button onClick={() => setIndex((current) => current + 1)}>
                {nextLabel}
              </Button>
            ) : (
              <Button variant="secondary" onClick={onClose}>
                {closeLabel}
              </Button>
            )}
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {banner}
        {!sequential && documents.length > 1 && (
          <SegmentedControl
            label="Dokumen"
            value={index}
            onChange={setIndex}
            options={documents.map((document, position) => ({ value: position, label: document.label ?? TYPES[document.type].label }))}
          />
        )}
        <div
          {...(scrolls && { role: "region", "aria-label": "Pratinjau surat, bisa digeser", tabIndex: 0 })}
          className="overflow-x-auto rounded-[20px] bg-[#F0F0F0] p-2 sm:p-4"
        >
          <QueryView query={query} skeleton={<Skeleton rows={3} className="h-24" />}>
            {(data) => <View ref={viewRef} data={data} />}
          </QueryView>
        </div>
      </div>
    </Modal>
  );
}
