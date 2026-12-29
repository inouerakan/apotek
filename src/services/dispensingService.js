import { get, post } from "./apiClient";

export const quoteDispense = (prescriptionId, body = {}, options) =>
  post(`/prescriptions/${prescriptionId}/dispense-quote`, body, options);
export const dispensePrescription = (prescriptionId, body, idempotencyKey) =>
  post(`/prescriptions/${prescriptionId}/dispense`, body, { idempotencyKey });
export const listDispensingEvents = (query) => get("/dispensing-events", query);
