import { get, patch, post } from "./apiClient";

export const listPurchaseInvoices = (query) => get("/purchase-invoices", query);
export const getPurchaseInvoice = (id) => get(`/purchase-invoices/${id}`);
export const createPurchaseInvoice = (body) => post("/purchase-invoices", body);
export const updatePurchaseInvoice = (id, body) => patch(`/purchase-invoices/${id}`, body);
export const postPurchaseInvoice = (id, idempotencyKey) =>
  post(`/purchase-invoices/${id}/post`, undefined, { idempotencyKey });
export const voidPurchaseInvoice = (id, reason) => post(`/purchase-invoices/${id}/void`, { reason });
/** links: [{ invoiceItemId, purchaseOrderItemId }]; null melepas tautannya. */
export const linkPurchaseOrders = (id, body) => post(`/purchase-invoices/${id}/order-links`, body);
