import React, { useId, useState } from "react";
import { Button, Modal, Textarea } from "../ui";
import { FormError, Notice } from "./states";

/**
 * Dialog berisi formulir. Enter mengirim, Escape atau Batal menutup, klik di luar tidak membuang isian.
 * `secondary` ({ label, onSubmit }): cara simpan kedua yang tetap memeriksa isian wajib, misalnya sebagai draf.
 * `write={false}` untuk formulir yang tetap harus bisa dikirim saat server tidak terjangkau.
 */
export function FormModal({
  open,
  onClose,
  title,
  subtitle,
  submitLabel = "Simpan",
  cancelLabel = "Batal",
  secondary,
  onSubmit,
  pending = false,
  error,
  disabled = false,
  danger = false,
  write = true,
  maxWidth = "max-w-lg",
  overlayClassName,
  children,
}) {
  const formId = useId();
  return (
    <Modal
      open={open}
      onClose={() => pending || onClose()}
      dismissible={false}
      title={title}
      subtitle={subtitle}
      maxWidth={maxWidth}
      overlayClassName={overlayClassName}
      footer={
        <>
          {/* Tiga tombol tidak muat sebaris di ponsel; tombol Tutup di atas dialog menggantikannya. */}
          <Button variant="secondary" onClick={onClose} disabled={pending} className={secondary && "max-sm:hidden"}>
            {cancelLabel}
          </Button>
          {secondary && (
            <Button
              variant="soft"
              write
              disabled={pending || disabled}
              onClick={() => document.getElementById(formId).reportValidity() && secondary.onSubmit()}
            >
              {secondary.label}
            </Button>
          )}
          <Button
            type="submit"
            form={formId}
            write={write}
            loading={pending}
            disabled={disabled}
            className={danger ? "bg-[#B91C1C] hover:bg-[#991B1B]" : ""}
          >
            {submitLabel}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onSubmit();
        }}
      >
        <FormError error={error} />
        {children}
      </form>
    </Modal>
  );
}

/**
 * Konfirmasi satu aksi. `action(reason)` memanggil service; dialog menutup sendiri bila berhasil.
 * `reasonLabel` membuat alasan wajib diisi, untuk aksi yang tercatat di jejak audit.
 */
export function ConfirmDialog({ open, onClose, ...props }) {
  return open ? <ConfirmBody onClose={onClose} {...props} /> : null;
}

function ConfirmBody({ title, children, confirmLabel, danger = false, reasonLabel, reasonPlaceholder, action, onClose, onDone }) {
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);

  async function confirm() {
    setPending(true);
    setError(null);
    const result = await action(reason.trim());
    setPending(false);
    if (!result.ok) return setError(result);
    onClose();
    onDone?.(result.data);
  }

  return (
    <FormModal
      open
      onClose={onClose}
      title={title}
      submitLabel={confirmLabel}
      onSubmit={confirm}
      pending={pending}
      error={error}
      danger={danger}
      maxWidth="max-w-md"
      overlayClassName="z-[60]"
    >
      <div className="text-[13.5px] text-[#5C5C60] leading-relaxed space-y-2">{children}</div>
      {reasonLabel && (
        <Textarea
          label={reasonLabel}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder={reasonPlaceholder}
          required
          minLength={5}
          maxLength={500}
          autoFocus
          textareaClassName="min-h-[80px]"
        />
      )}
    </FormModal>
  );
}

/** Kata sandi sementara hanya dikirim server satu kali, jadi harus terlihat jelas dan bisa disalin. */
export function SecretDialog({ secret, onClose }) {
  return (
    <Modal
      open={Boolean(secret)}
      onClose={onClose}
      dismissible={false}
      title="Kata sandi sementara"
      subtitle={secret && `Untuk ${secret.username}`}
      maxWidth="max-w-md"
      overlayClassName="z-[60]"
      footer={<Button onClick={onClose}>Sudah saya catat</Button>}
    >
      <div className="space-y-4">
        <output className="block w-full rounded-[16px] bg-[#F1F1F1] px-4 py-4 text-center font-mono text-[20px] font-semibold tracking-wide text-[#141416] select-all break-all">
          {secret?.password}
        </output>
        <Notice tone="warning">
          Kata sandi ini hanya tampil sekali. Berikan langsung kepada pemilik akun. Aplikasi akan memintanya membuat kata
          sandi baru saat pertama masuk.
        </Notice>
      </div>
    </Modal>
  );
}
