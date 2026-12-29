import { get, patch, post } from "./apiClient";

export const listStock = (query) => get("/inventory/stock", query);
export const listBatches = (query, options) => get("/inventory/batches", query, options);
export const updateBatch = (id, body) => patch(`/inventory/batches/${id}`, body);
export const listMovements = (query) => get("/inventory/movements", query);
export const getReconciliation = () => get("/inventory/reconciliation");

export const listAdjustments = (query) => get("/inventory/adjustments", query);
export const getAdjustment = (id) => get(`/inventory/adjustments/${id}`);
export const createAdjustment = (body) => post("/inventory/adjustments", body);
export const postAdjustment = (id, idempotencyKey) =>
  post(`/inventory/adjustments/${id}/post`, undefined, { idempotencyKey });
export const cancelAdjustment = (id) => post(`/inventory/adjustments/${id}/cancel`);
