import { get, patch, post } from "./apiClient";

export const getPharmacyProfile = () => get("/settings/pharmacy-profile");
export const updatePharmacyProfile = (body) => patch("/settings/pharmacy-profile", body);
export const verifyOrderLetters = (expectedUpdatedAt) => post("/settings/pharmacy-profile/verify-order-letters", { expectedUpdatedAt });
export const getConsultationFee = () => get("/settings/consultation-fee");
export const setConsultationFee = (amount) => patch("/settings/consultation-fee", { amount });
