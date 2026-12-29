import { get, patch, post, put } from "./apiClient";

export const listUsers = (query) => get("/users", query);
export const createUser = (body) => post("/users", body);
export const updateUser = (id, body) => patch(`/users/${id}`, body);
export const deactivateUser = (id) => post(`/users/${id}/deactivate`);
export const resetUserPassword = (id) => post(`/users/${id}/reset-password`);
export const setUserRoles = (id, roles) => put(`/users/${id}/roles`, { roles });

export const listRoles = () => get("/roles");
export const listPermissions = () => get("/permissions");
export const setRolePermissions = (code, permissions) => put(`/roles/${code}/permissions`, { permissions });

export const listAuditLogs = (query) => get("/audit-logs", query);
