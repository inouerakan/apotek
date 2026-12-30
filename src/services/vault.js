import { isTauriRuntime } from "../utils/runtime";

/**
 * Refresh token aplikasi native disimpan di brankas OS (Windows Credential Manager, Android Keystore).
 * Browser tidak memakai ini: tokennya berupa cookie HttpOnly yang tidak bisa dibaca JavaScript.
 */
async function invoke(command, args) {
  const { invoke: call } = await import("@tauri-apps/api/core");
  return call(command, args);
}

export const isNative = isTauriRuntime();

export const vault = {
  /** Brankas yang tidak bisa dibaca diperlakukan sebagai belum masuk. */
  read: () => invoke("vault_read").catch(() => null),
  /** Gagal menyimpan bukan alasan memutus sesi; pengguna hanya perlu masuk lagi saat aplikasi dibuka ulang. */
  write: (token) => invoke("vault_write", { token }).catch(() => undefined),
  clear: () => invoke("vault_clear").catch(() => undefined),
};
