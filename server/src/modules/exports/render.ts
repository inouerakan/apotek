import { Worker } from "node:worker_threads";
import { AppError } from "../../common/errors.js";
import type { RenderJob, RenderResult } from "./render/report.js";

const TIMEOUT_MS = 120_000;
const MEMORY_LIMIT_MB = 512;

/** Kode sumber dijalankan sebagai .ts saat pengembangan dan tes, sebagai .js setelah build. */
const workerUrl = new URL(`./render/worker.${import.meta.url.endsWith(".ts") ? "ts" : "js"}`, import.meta.url);

/**
 * Membuat berkas di worker thread: menyusun ribuan baris PDF memakan CPU beberapa detik dan tidak boleh
 * menahan transaksi kasir. Bila memorinya habis, hanya worker ini yang berhenti.
 */
export function renderToFile(job: RenderJob): Promise<RenderResult> {
  const worker = new Worker(workerUrl, {
    workerData: job,
    resourceLimits: { maxOldGenerationSizeMb: MEMORY_LIMIT_MB },
  });
  const timer = setTimeout(() => void worker.terminate(), TIMEOUT_MS);
  return new Promise<RenderResult>((resolve, reject) => {
    worker.once("message", resolve);
    worker.once("error", (error: NodeJS.ErrnoException) =>
      reject(error.code === "ERR_WORKER_OUT_OF_MEMORY" ? tooLarge() : error),
    );
    worker.once("exit", () => reject(tooLarge()));
  }).finally(() => clearTimeout(timer));
}

const tooLarge = () => new AppError("VALIDATION_ERROR", "Data terlalu besar untuk satu berkas. Persempit rentang tanggal.");
