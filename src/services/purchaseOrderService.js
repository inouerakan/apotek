import { download, get, patch, post } from "./apiClient";

export const listPurchaseOrders = (query) => get("/purchase-orders", query);
export const getPurchaseOrder = (id) => get(`/purchase-orders/${id}`);
export const listOrderHistory = (id) => get(`/purchase-orders/${id}/history`);
export const createPurchaseOrder = (body, idempotencyKey) => post("/purchase-orders", body, { idempotencyKey });
export const updatePurchaseOrder = (id, body) => patch(`/purchase-orders/${id}`, body);
/** action: submit, return, approve, order, revise, atau cancel. */
export const changePurchaseOrder = (id, action, body) => post(`/purchase-orders/${id}/${action}`, body);

/** Unggahan 8 MB lewat jaringan ponsel butuh waktu lebih lama dari permintaan biasa. */
export const addOrderAttachment = (id, body) => post(`/purchase-orders/${id}/attachments`, body, { timeoutMs: 120_000 });
export const downloadOrderAttachment = (id, attachmentId) => download(`/purchase-orders/${id}/attachments/${attachmentId}`);
export const removeOrderAttachment = (id, attachmentId, reason) =>
  post(`/purchase-orders/${id}/attachments/${attachmentId}/remove`, { reason });
