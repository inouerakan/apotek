import { get, patch, post } from "./apiClient";

export const listDoctors = (query, options) => get("/doctors", query, options);
export const createDoctor = (body) => post("/doctors", body);
export const updateDoctor = (id, body) => patch(`/doctors/${id}`, body);
