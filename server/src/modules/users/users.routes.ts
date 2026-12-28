import type { FastifyInstance } from "fastify";
import { defineRoutes } from "../../common/route.js";
import { idParams } from "../../common/validation.js";
import * as schemas from "./users.schemas.js";
import * as service from "./users.service.js";

export function userRoutes(app: FastifyInstance) {
  const route = defineRoutes(app, "Pengguna dan role");

  route({
    method: "GET",
    url: "/users",
    access: "users.read",
    summary: "Daftar pengguna",
    query: schemas.listUsersQuery,
    handler: ({ ctx, query }) => service.listUsers(ctx, query),
  });
  route({
    method: "POST",
    url: "/users",
    access: "users.create",
    summary: "Menambah pengguna; kata sandi sementara dikembalikan sekali",
    body: schemas.createUserBody,
    status: 201,
    handler: ({ ctx, body }) => service.createUser(ctx, body),
  });
  route({
    method: "PATCH",
    url: "/users/:id",
    access: "users.update",
    summary: "Mengubah profil atau mengaktifkan kembali pengguna",
    params: idParams,
    body: schemas.updateUserBody,
    handler: ({ ctx, params, body }) => service.updateUser(ctx, params.id, body),
  });
  route({
    method: "POST",
    url: "/users/:id/deactivate",
    access: "users.deactivate",
    summary: "Menonaktifkan pengguna dan mencabut semua sesinya",
    params: idParams,
    handler: ({ ctx, params }) => service.deactivateUser(ctx, params.id),
  });
  route({
    method: "POST",
    url: "/users/:id/reset-password",
    access: "users.update",
    summary: "Membuat kata sandi sementara baru",
    params: idParams,
    handler: ({ ctx, params }) => service.resetPassword(ctx, params.id),
  });
  route({
    method: "PUT",
    url: "/users/:id/roles",
    access: "roles.manage",
    summary: "Mengganti role pengguna",
    params: idParams,
    body: schemas.setRolesBody,
    handler: ({ ctx, params, body }) => service.setUserRoles(ctx, params.id, body.roles),
  });
  route({
    method: "GET",
    url: "/roles",
    access: "users.read",
    summary: "Daftar role beserta permission",
    handler: ({ ctx }) => service.listRoles(ctx),
  });
  route({
    method: "GET",
    url: "/permissions",
    access: "users.read",
    summary: "Daftar permission",
    handler: () => service.listPermissions(),
  });
  route({
    method: "PUT",
    url: "/roles/:code/permissions",
    access: "roles.manage",
    summary: "Mengganti permission sebuah role (kecuali Admin)",
    params: schemas.roleParams,
    body: schemas.setPermissionsBody,
    handler: ({ ctx, params, body }) => service.setRolePermissions(ctx, params.code, body.permissions),
  });
}
