import { get, patch, post } from "./apiClient";

export const listPatients = (query, options) => get("/patients", query, options);
export const getPatient = (id) => get(`/patients/${id}`);
export const createPatient = (body) => post("/patients", body);
export const updatePatient = (id, body) => patch(`/patients/${id}`, body);
export const archivePatient = (id) => post(`/patients/${id}/archive`);
export const restorePatient = (id) => post(`/patients/${id}/restore`);
export const listPatientPrescriptions = (id, query) => get(`/patients/${id}/prescriptions`, query);
