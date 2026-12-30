import React, { useState } from "react";
import { Eye, FileDown, Paperclip, Trash2 } from "lucide-react";
import { useCan, useForm } from "../../hooks/useApp";
import { addOrderAttachment, downloadOrderAttachment, removeOrderAttachment } from "../../services";
import { formatTimestampWIB } from "../../utils/dates";
import { saveFile } from "../../utils/files";
import { formatBytes } from "../../utils/format";
import { notify, notifyResult } from "../../utils/notify";
import { ConfirmDialog, FormModal, Section } from "../common";
import { Button, Card, Modal, PillInput } from "../ui";

const MAX_BYTES = 8 * 1024 * 1024;

const toBase64 = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.slice(reader.result.indexOf(",") + 1));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

/** Foto atau PDF surat asli dan balasan PBF. Berkasnya disimpan server tanpa diubah. */
export function OrderAttachments({ order, onChanged }) {
  const canChange = useCan()("purchase_orders.create");
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [busy, setBusy] = useState("");

  async function open(attachment, action) {
    setBusy(`${action} ${attachment.id}`);
    const result = await downloadOrderAttachment(order.id, attachment.id);
    setBusy("");
    if (!notifyResult(result)) return;
    if (action === "view") return setViewing({ name: attachment.file_name, url: URL.createObjectURL(result.data.blob) });
    try {
      await saveFile(result.data.blob, result.data.fileName);
    } catch {
      notify("Berkas tidak bisa disimpan di lokasi itu.", "error");
    }
  }

  return (
    <Card className="p-5 lg:p-6">
      <Section
        title="Lampiran"
        action={
          canChange && (
            <Button variant="soft" size="sm" write onClick={() => setAdding(true)}>
              <Paperclip className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
              Unggah
            </Button>
          )
        }
      >
        {order.attachments.length === 0 ? (
          <p className="text-[13px] text-[#5C5C60]">
            {order.source === "MANUAL" ? "Belum ada foto atau PDF surat aslinya." : "Belum ada lampiran, misalnya surat bertanda tangan atau balasan PBF."}
          </p>
        ) : (
          <ul className="divide-y divide-[#EFEFEF]">
            {order.attachments.map((attachment) => {
              const isImage = attachment.mime_type.startsWith("image/");
              const isBasis = order.approved_at && attachment.uploaded_at <= order.approved_at;
              return (
                <li key={attachment.id} className="py-3 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                  <div className="min-w-0 flex-1 basis-[180px] text-[13px]">
                    <div className="font-medium break-words">{attachment.file_name}</div>
                    {attachment.description && <div className="break-words">{attachment.description}</div>}
                    <div className="text-[12px] text-[#5C5C60]">
                      {[formatBytes(attachment.size_bytes), attachment.uploaded_by_name, formatTimestampWIB(attachment.uploaded_at)].join(" · ")}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {isImage && (
                      <Button variant="icon-soft" aria-label={`Lihat ${attachment.file_name}`} loading={busy === `view ${attachment.id}`} onClick={() => open(attachment, "view")}>
                        <Eye className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
                      </Button>
                    )}
                    <Button variant="icon-soft" aria-label={`Simpan ${attachment.file_name}`} loading={busy === `save ${attachment.id}`} onClick={() => open(attachment, "save")}>
                      <FileDown className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
                    </Button>
                    {canChange && !isBasis && order.status !== "CANCELLED" && (
                      <Button variant="icon-soft" write aria-label={`Lepas ${attachment.file_name}`} onClick={() => setRemoving(attachment)}>
                        <Trash2 className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      {adding && <UploadModal order={order} onClose={() => setAdding(false)} onSaved={onChanged} />}
      {viewing && (
        <Modal open onClose={() => setViewing(null)} title={viewing.name} maxWidth="max-w-4xl">
          <img src={viewing.url} onLoad={() => URL.revokeObjectURL(viewing.url)} alt={`Lampiran ${viewing.name}`} className="mx-auto max-w-full rounded-[12px]" />
        </Modal>
      )}
      <ConfirmDialog
        open={Boolean(removing)}
        onClose={() => setRemoving(null)}
        title="Lepas lampiran"
        confirmLabel="Lepas lampiran"
        danger
        reasonLabel="Alasan melepas"
        action={(reason) => removeOrderAttachment(order.id, removing.id, reason)}
        onDone={() => {
          notify("Lampiran dilepas.", "info");
          onChanged();
        }}
      >
        {removing?.file_name} tidak tampil lagi di surat ini. Berkas dan jejaknya tetap tersimpan di server.
      </ConfirmDialog>
    </Card>
  );
}

function UploadModal({ order, onClose, onSaved }) {
  const form = useForm({ file: null, description: "" });
  const { file } = form.values;
  const isTooLarge = file && file.size > MAX_BYTES;

  async function save() {
    const result = await form.submit(async (values) =>
      addOrderAttachment(order.id, { fileName: values.file.name, contentBase64: await toBase64(values.file), description: values.description })
    );
    if (!result?.ok) return;
    notify(`${file.name} diunggah.`);
    onClose();
    onSaved();
  }

  return (
    <FormModal open onClose={onClose} title="Unggah lampiran" submitLabel="Unggah" onSubmit={save} pending={form.pending} error={form.error} disabled={isTooLarge} maxWidth="max-w-md">
      <PillInput
        label="Foto atau PDF"
        type="file"
        accept="image/jpeg,image/png,application/pdf"
        required
        helper="JPG, PNG, atau PDF, maksimal 8 MB. Berkas asli disimpan tanpa diubah."
        error={isTooLarge ? `Ukurannya ${formatBytes(file.size)}. Maksimal 8 MB.` : undefined}
        inputClassName="pl-1.5 py-1.5 file:mr-3 file:h-8 file:rounded-full file:border-0 file:bg-white file:px-3.5 file:text-[13px] file:font-medium file:cursor-pointer cursor-pointer"
        onChange={(event) => form.set("file", event.target.files[0] ?? null)}
      />
      <PillInput label="Keterangan" placeholder="Halaman 1, atau balasan PBF" maxLength={200} {...form.field("description")} />
    </FormModal>
  );
}
