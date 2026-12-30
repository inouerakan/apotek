import { get, patch, post } from "./apiClient";

export const getPricing = (medicineId) => get(`/medicines/${medicineId}/pricing`);
export const updatePricing = (medicineId, body) => patch(`/medicines/${medicineId}/pricing`, body);
export const listPriceHistory = (medicineId, query) => get(`/medicines/${medicineId}/price-history`, query);
export const previewPrice = (body, options) => post("/pricing/preview", body, options);
