import { get, patch, post, put } from "./apiClient";

export const listMedicines = (query, options) => get("/medicines", query, options);
export const getMedicine = (id) => get(`/medicines/${id}`);
export const createMedicine = (body) => post("/medicines", body);
export const updateMedicine = (id, body) => patch(`/medicines/${id}`, body);
export const setMedicineConversions = (id, conversions) => put(`/medicines/${id}/conversions`, { conversions });
export const archiveMedicine = (id) => post(`/medicines/${id}/archive`);
export const restoreMedicine = (id) => post(`/medicines/${id}/restore`);

export const listCategories = () => get("/medicine-categories");
export const createCategory = (name) => post("/medicine-categories", { name });
export const listUnits = () => get("/units");
export const createUnit = (body) => post("/units", body);
