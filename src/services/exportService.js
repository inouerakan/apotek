import { download, get, post } from "./apiClient";
import { fail } from "./config";

/** Hanya parameter yang diisi yang dikirim. */
export const requestExport = ({ type, format, filters = {} }) =>
  post("/exports", {
    type,
    format,
    filters: Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== "" && value != null)),
  });
export const listExports = (query) => get("/exports", query);
export const downloadExport = (id) => download(`/exports/${id}/download`);

const isWaiting = (job) => job.ok && ["PENDING", "RUNNING"].includes(job.data.status);

/** Meminta berkas, menunggu server menyusunnya (paling lama sekitar satu menit), lalu mengunduhnya. */
export async function exportFile(input) {
  let job = await requestExport(input);
  for (let attempt = 0; isWaiting(job); attempt += 1) {
    if (attempt === 60) return fail("TIMEOUT", "Berkas masih disusun. Unduh nanti dari Laporan, bagian Berkas ekspor.");
    await new Promise((resolve) => setTimeout(resolve, attempt < 3 ? 300 : 1_000));
    job = await get(`/exports/${job.data.id}`);
  }
  if (!job.ok) return job;
  return job.data.status === "SUCCESS" ? downloadExport(job.data.id) : fail("EXPORT_FAILED", job.data.error_message);
}
