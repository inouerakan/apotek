import { get, patch, post } from "./apiClient";

export const listPrescriptions = (query) => get("/prescriptions", query);
export const getPrescription = (id) => get(`/prescriptions/${id}`);
export const createPrescription = (body) => post("/prescriptions", body);
export const updatePrescription = (id, body) => patch(`/prescriptions/${id}`, body);
export const linkPrescriptionItem = (id, itemId, body) =>
  post(`/prescriptions/${id}/items/${itemId}/link-medicine`, body);
export const updateConsultationFee = (id, body) => patch(`/prescriptions/${id}/consultation-fee`, body);
export const archivePrescription = (id) => post(`/prescriptions/${id}/archive`);
export const restorePrescription = (id) => post(`/prescriptions/${id}/restore`);
export const cancelPrescription = (id, reason) => post(`/prescriptions/${id}/cancel`, { reason });

/** Bahan resep periode berikutnya. Resep baru tetap harus dibuat sendiri oleh dokter. */
export const getContinuation = (id) => get(`/prescriptions/${id}/continuation-suggestions`);
export const suggestDosage = (q, options) => get("/dosage-instructions/suggestions", { q }, options);
export const listDosageInstructions = (q) => get("/dosage-instructions", q ? { q } : undefined);
export const createDosageInstruction = (instructionText) => post("/dosage-instructions", { instructionText });
export const deleteDosageInstruction = (id) => post(`/dosage-instructions/${id}/delete`);
