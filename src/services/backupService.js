import { download, get, post } from "./apiClient";

export const listBackups = (query) => get("/admin/backups", query);
export const startBackup = () => post("/admin/backups");
export const downloadBackup = (id) => download(`/admin/backups/${id}/download`);
export const listRestoreDrills = (query) => get("/admin/restore-drills", query);
/** `report` adalah isi berkas --report dari `npm run restore:check`, tanpa diubah. */
export const recordRestoreDrill = (report) => post("/admin/restore-drills", report);
export const getSystemStatus = () => get("/admin/system-status");
