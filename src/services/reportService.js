import { get } from "./apiClient";

export const getSalesReport = (query) => get("/reports/sales", query);
export const getProfitReport = (query) => get("/reports/profit", query);
export const getInventoryReport = (query) => get("/reports/inventory", query);
export const getPrescriptionReport = (query) => get("/reports/prescriptions", query);
