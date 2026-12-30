import { download, get, post } from "./apiClient";

const orderLetter = (format) => (id) => {
  const [orderId, revision] = id.split("/");
  return `/purchase-orders/${orderId}/${format}?revision=${revision}`;
};

/**
 * Dokumen cetak: alamat datanya dan alamat PDF-nya. Nama jenisnya juga dipakai untuk catatan cetak ulang, kecuali
 * surat pesanan: isinya sudah dibekukan per revisi, jadi cetakannya selalu sama.
 */
const DOCUMENTS = {
  RECEIPT: { data: (id) => `/sales/${id}/receipt-data`, pdf: (id) => `/sales/${id}/receipt-pdf` },
  APOGRAPH: {
    data: (id) => `/dispensing-events/${id}/apograph-data`,
    pdf: (id) => `/dispensing-events/${id}/apograph-pdf`,
  },
  PRESCRIPTION: { data: (id) => `/prescriptions/${id}/print-data`, pdf: (id) => `/prescriptions/${id}/print-pdf` },
  /** id: "<id surat>/<revisi>" */
  ORDER_LETTER: { data: orderLetter("letter"), pdf: orderLetter("letter-pdf") },
  /** id: jenis surat */
  ORDER_SAMPLE: { data: (type) => `/purchase-order-templates/${type}`, pdf: (type) => `/purchase-order-templates/${type}/pdf` },
};

export const getDocument = (type, id) => get(DOCUMENTS[type].data(id));
export const downloadDocument = (type, id) => download(DOCUMENTS[type].pdf(id));
export const recordPrint = (type, id) => post("/document-prints", { documentType: type, referenceId: id });
