import { download, get, post } from "./apiClient";

/** Tiga dokumen cetak: alamat datanya, alamat PDF-nya, dan jenis untuk catatan cetak ulang. */
const DOCUMENTS = {
  RECEIPT: { data: (id) => `/sales/${id}/receipt-data`, pdf: (id) => `/sales/${id}/receipt-pdf` },
  APOGRAPH: {
    data: (id) => `/dispensing-events/${id}/apograph-data`,
    pdf: (id) => `/dispensing-events/${id}/apograph-pdf`,
  },
  PRESCRIPTION: { data: (id) => `/prescriptions/${id}/print-data`, pdf: (id) => `/prescriptions/${id}/print-pdf` },
};

export const getDocument = (type, id) => get(DOCUMENTS[type].data(id));
export const downloadDocument = (type, id) => download(DOCUMENTS[type].pdf(id));
export const recordPrint = (type, id) => post("/document-prints", { documentType: type, referenceId: id });
