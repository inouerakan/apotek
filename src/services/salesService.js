import { get, post } from "./apiClient";

export const quoteSale = (body, options) => post("/sales/quote", body, options);
export const createSale = (body, idempotencyKey) => post("/sales", body, { idempotencyKey });
export const listSales = (query) => get("/sales", query);
export const getSale = (id) => get(`/sales/${id}`);
export const voidSale = (id, reason, idempotencyKey) => post(`/sales/${id}/void`, { reason }, { idempotencyKey });
