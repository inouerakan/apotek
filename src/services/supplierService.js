import { get, patch, post } from "./apiClient";

export const listSuppliers = (query, options) => get("/suppliers", query, options);
export const createSupplier = (body) => post("/suppliers", body);
export const updateSupplier = (id, body) => patch(`/suppliers/${id}`, body);
