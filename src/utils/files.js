import { isAndroid, isTauriRuntime } from "./runtime";

/**
 * Menyimpan berkas ke perangkat. Mengembalikan false bila pengguna membatalkan.
 *
 * - Aplikasi desktop dan Android: dialog simpan bawaan OS.
 * - Browser ponsel: lembar bagikan, supaya PDF bisa langsung dikirim atau dicetak aplikasi lain.
 * - Browser desktop: unduhan biasa.
 */
export async function saveFile(blob, fileName) {
  if (isTauriRuntime()) {
    const [{ save }, { writeFile }] = await Promise.all([import("@tauri-apps/plugin-dialog"), import("@tauri-apps/plugin-fs")]);
    const extension = fileName.split(".").pop();
    const target = await save({ defaultPath: fileName, filters: [{ name: extension.toUpperCase(), extensions: [extension] }] });
    if (!target) return false;
    await writeFile(target, new Uint8Array(await blob.arrayBuffer()));
    return true;
  }

  const file = new File([blob], fileName, { type: blob.type });
  if (isAndroid() && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch (error) {
      if (error.name === "AbortError") return false;
      // Lembar bagikan ditolak browser; unduh seperti biasa.
    }
  }

  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = fileName;
  link.click();
  // Dibebaskan belakangan: sebagian browser baru membaca blob setelah klik selesai.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  return true;
}

/** Menyalin teks. Cadangan execCommand untuk halaman tanpa HTTPS, misalnya saat dev lewat LAN. */
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    const copied = document.execCommand("copy");
    area.remove();
    return copied;
  }
}
