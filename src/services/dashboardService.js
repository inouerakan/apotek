import { get } from "./apiClient";

export const getDashboardSummary = (query) => get("/dashboard/summary", query);
export const getMedicineTrend = (query) => get("/dashboard/medicine-trend", query);
