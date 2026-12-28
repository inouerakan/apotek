/**
 * Titik masuk worker thread. Berkas di folder ini saling mengimpor dengan akhiran .ts agar Node
 * bisa menjalankannya langsung saat pengembangan dan tes; `tsc` menggantinya menjadi .js saat build.
 */
import { createHash } from "node:crypto";
import { readFile, rename } from "node:fs/promises";
import { parentPort, workerData } from "node:worker_threads";
import type { RenderJob, RenderResult } from "./report.ts";

const { format, report, path } = workerData as RenderJob;
const partial = `${path}.part`;

if (format === "CSV") await (await import("./csv.ts")).renderCsv(report, partial);
else if (format === "XLSX") await (await import("./xlsx.ts")).renderXlsx(report, partial);
else await (await import("./pdf.ts")).renderPdf(report, partial);

const bytes = await readFile(partial);
const result: RenderResult = { sizeBytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") };
await rename(partial, path);
parentPort!.postMessage(result);
