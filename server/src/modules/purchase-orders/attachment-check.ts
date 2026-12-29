import { inflateSync } from "node:zlib";
import { invalid } from "../../common/errors.js";

export const MAX_ATTACHMENT_BYTES = 8 * 1024 * 1024;

export type AttachmentType = "image/jpeg" | "image/png" | "application/pdf";
export const EXTENSIONS: Record<AttachmentType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "application/pdf": "pdf",
};

const JPEG_START = Buffer.from("ffd8ff", "hex");
const JPEG_END = Buffer.from("ffd9", "hex");
const PNG_START = Buffer.from("89504e470d0a1a0a", "hex");
const PNG_END = Buffer.from("49454e44ae426082", "hex");

/** Isi PDF yang bisa menjalankan sesuatu, membawa berkas lain, atau mengirim data saat dibuka. */
const ACTIVE_CONTENT = /\/(JavaScript|Launch|EmbeddedFiles?|RichMedia|Rendition|XFA|SubmitForm|ImportData)\b/;
const MAX_INFLATED = 32 * 1024 * 1024;

const uninspectable = () => invalid("PDF ini tidak bisa diperiksa. Pindai ulang suratnya, atau unggah sebagai foto.");

/** Nama objek PDF boleh ditulis dengan kode heksadesimal, mis. /J#61vaScript. */
const plainNames = (text: string) =>
  text.replace(/#([0-9a-fA-F]{2})/g, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)));

function rejectActiveContent(text: string) {
  const [, name] = ACTIVE_CONTENT.exec(plainNames(text)) ?? [];
  if (name) throw invalid("PDF ini berisi skrip, tautan ke program, atau berkas lain di dalamnya, jadi tidak bisa dilampirkan.");
}

function checkPdf(content: Buffer) {
  const text = content.toString("latin1");
  if (!text.slice(-1024).includes("%%EOF")) throw invalid("Berkas PDF ini terpotong atau rusak.");
  const readable = plainNames(text);
  if (/\/Encrypt\b/.test(readable)) throw invalid("PDF ini terkunci. Unggah versi tanpa kata sandi.");
  rejectActiveContent(text);

  // Sejak PDF 1.5 objek bisa disimpan terkompresi di dalam object stream; isinya ikut diperiksa.
  let inspected = 0;
  for (let at = text.indexOf("/ObjStm"); at !== -1; at = text.indexOf("/ObjStm", at + 7)) {
    const opening = /stream\r?\n/g;
    opening.lastIndex = at;
    const start = opening.exec(text) ? opening.lastIndex : -1;
    const end = text.indexOf("endstream", start);
    const dictionary = text.slice(text.lastIndexOf("obj", at), start);
    if (start === -1 || end === -1 || /\/DecodeParms\b/.test(dictionary)) throw uninspectable();
    const filters = /\/Filter\s*(\[[^\]]*\]|\/\w+)/.exec(dictionary)?.[1]?.match(/\/\w+/g) ?? [];
    if (filters.length > 1 || (filters[0] ?? "/FlateDecode") !== "/FlateDecode") throw uninspectable();
    const stored = content.subarray(start, end);
    let objects = stored;
    if (filters.length === 1) {
      try {
        objects = inflateSync(stored, { maxOutputLength: MAX_INFLATED });
      } catch {
        throw uninspectable();
      }
    }
    rejectActiveContent(objects.toString("latin1"));
    inspected += 1;
  }
  if (inspected < (readable.match(/\/ObjStm\b/g)?.length ?? 0)) throw uninspectable();
}

/** Menentukan jenis dari isinya, bukan dari nama berkas. Berkas asli tidak pernah diubah. */
export function inspectAttachment(content: Buffer): AttachmentType {
  if (content.length === 0) throw invalid("Berkas ini kosong.");
  if (content.length > MAX_ATTACHMENT_BYTES) throw invalid("Ukuran berkas maksimal 8 MB.");
  const startsWith = (signature: Buffer) => content.subarray(0, signature.length).equals(signature);
  if (startsWith(JPEG_START) && content.includes(JPEG_END)) return "image/jpeg";
  if (startsWith(PNG_START) && content.includes(PNG_END)) return "image/png";
  if (content.subarray(0, 5).toString("latin1") === "%PDF-") {
    checkPdf(content);
    return "application/pdf";
  }
  throw invalid("Lampiran harus berupa foto JPEG atau PNG, atau berkas PDF yang utuh.");
}
