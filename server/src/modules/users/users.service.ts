import { eq } from "drizzle-orm";
import { audit } from "../../common/audit.js";
import { requirePermission, type Context } from "../../common/context.js";
import { AppError, notFound } from "../../common/errors.js";
import { PERMISSIONS, type RoleCode } from "../../common/permissions.js";
import { Page } from "../../common/validation.js";
import { inTransaction } from "../../db/client.js";
import { users } from "../../db/schema/index.js";
import { revokeAllSessions } from "../auth/auth.repository.js";
import { hashPassword, temporaryPassword } from "../auth/passwords.js";
import * as repository from "./users.repository.js";
import type { CreateUserInput, UpdateUserInput } from "./users.schemas.js";

const userDto = (row: repository.UserRow) => ({
  id: row.id,
  username: row.username,
  display_name: row.display_name,
  email: row.email,
  is_active: row.is_active,
  must_change_password: row.must_change_password,
  roles: row.roles,
  doctor_id: row.doctor_id,
  doctor_name: row.doctor_name,
  last_login_at: row.last_login_at,
  created_at: row.created_at,
});

/** Seseorang tidak boleh mengelola akun yang haknya melebihi haknya sendiri. */
function assertOutranks(ctx: Context, target: readonly string[]) {
  if (target.some((permission) => !ctx.actor.permissions.has(permission))) {
    throw new AppError("FORBIDDEN", "Akun atau role ini memiliki hak lebih tinggi dari Anda.");
  }
}

async function loadManageable(ctx: Context, id: string) {
  const user = await repository.findUser(ctx.db, id);
  if (!user) throw notFound("Pengguna");
  assertOutranks(ctx, user.permissions);
  return user;
}

async function permissionsOfRoles(ctx: Context, codes: readonly string[]) {
  const roles = await repository.listRoles(ctx.db);
  return roles.filter((role) => codes.includes(role.code)).flatMap((role) => role.permissions);
}

export async function listUsers(ctx: Context, query: Parameters<typeof repository.listUsers>[1]) {
  const { rows, total } = await repository.listUsers(ctx.db, query);
  return new Page(rows.map(userDto), total, query.page, query.pageSize);
}

export async function createUser(ctx: Context, input: CreateUserInput) {
  if (input.roles.length > 0) {
    requirePermission(ctx, "roles.manage");
    assertOutranks(ctx, await permissionsOfRoles(ctx, input.roles));
  }
  const password = temporaryPassword();
  const passwordHash = await hashPassword(password);
  const id = await inTransaction(ctx.db, async (tx) => {
    const [created] = await tx
      .insert(users)
      .values({
        username: input.username,
        displayName: input.displayName,
        email: input.email ?? null,
        passwordHash,
        mustChangePassword: true,
      })
      .returning({ id: users.id });
    await repository.replaceUserRoles(tx, created!.id, input.roles);
    await audit(tx, ctx, { action: "user.create", entityType: "user", entityId: created!.id, after: input });
    return created!.id;
  });
  // Kata sandi sementara hanya ditampilkan sekali di sini.
  return { ...userDto((await repository.findUser(ctx.db, id))!), temporary_password: password };
}

export async function updateUser(ctx: Context, id: string, input: UpdateUserInput) {
  const before = await loadManageable(ctx, id);
  if (input.isActive && !before.is_active) requirePermission(ctx, "users.deactivate");
  await inTransaction(ctx.db, async (tx) => {
    await tx
      .update(users)
      .set({
        ...(input.displayName !== undefined && { displayName: input.displayName }),
        ...(input.email !== undefined && { email: input.email }),
        ...(input.isActive && { isActive: true }),
        updatedAt: ctx.now,
      })
      .where(eq(users.id, id));
    await audit(tx, ctx, {
      action: "user.update",
      entityType: "user",
      entityId: id,
      before: userDto(before),
      after: input,
    });
  });
  return userDto((await repository.findUser(ctx.db, id))!);
}

export async function deactivateUser(ctx: Context, id: string) {
  const user = await loadManageable(ctx, id);
  if (id === ctx.actor.userId) throw new AppError("CONFLICT", "Anda tidak dapat menonaktifkan akun sendiri.");
  await inTransaction(ctx.db, async (tx) => {
    if (user.roles.includes("ADMIN") && (await repository.countOtherActiveAdmins(tx, id)) === 0) {
      throw new AppError("CONFLICT", "Harus ada minimal satu admin aktif.");
    }
    await tx.update(users).set({ isActive: false, updatedAt: ctx.now }).where(eq(users.id, id));
    await revokeAllSessions(tx, id, "DEACTIVATED", ctx.now);
    await audit(tx, ctx, { action: "user.deactivate", entityType: "user", entityId: id });
  });
  return userDto((await repository.findUser(ctx.db, id))!);
}

export async function resetPassword(ctx: Context, id: string) {
  await loadManageable(ctx, id);
  if (id === ctx.actor.userId) throw new AppError("CONFLICT", "Gunakan menu ganti kata sandi untuk akun sendiri.");
  const password = temporaryPassword();
  const passwordHash = await hashPassword(password);
  await inTransaction(ctx.db, async (tx) => {
    await tx.update(users).set({ passwordHash, mustChangePassword: true, updatedAt: ctx.now }).where(eq(users.id, id));
    await revokeAllSessions(tx, id, "PASSWORD_RESET", ctx.now);
    await audit(tx, ctx, { action: "user.password_reset", entityType: "user", entityId: id });
  });
  return { temporary_password: password };
}

export async function setUserRoles(ctx: Context, id: string, codes: RoleCode[]) {
  const user = await loadManageable(ctx, id);
  assertOutranks(ctx, await permissionsOfRoles(ctx, codes));
  await inTransaction(ctx.db, async (tx) => {
    const losesAdmin = user.roles.includes("ADMIN") && !codes.includes("ADMIN");
    if (losesAdmin && (await repository.countOtherActiveAdmins(tx, id)) === 0) {
      throw new AppError("CONFLICT", "Harus ada minimal satu admin aktif.");
    }
    await repository.replaceUserRoles(tx, id, codes);
    await audit(tx, ctx, {
      action: "user.roles_changed",
      entityType: "user",
      entityId: id,
      before: { roles: user.roles },
      after: { roles: codes },
    });
  });
  return userDto((await repository.findUser(ctx.db, id))!);
}

export const listRoles = (ctx: Context) => repository.listRoles(ctx.db);

export const listPermissions = () =>
  Object.entries(PERMISSIONS).map(([code, description]) => ({ code, description, group: code.split(".")[0] }));

export async function setRolePermissions(ctx: Context, code: RoleCode, permissions: string[]) {
  if (code === "ADMIN") throw new AppError("CONFLICT", "Role Admin selalu memiliki semua hak akses.");
  assertOutranks(ctx, permissions);
  const before = (await repository.listRoles(ctx.db)).find((role) => role.code === code);
  await inTransaction(ctx.db, async (tx) => {
    await repository.replaceRolePermissions(tx, code, permissions);
    await audit(tx, ctx, {
      action: "role.permissions_changed",
      entityType: "role",
      entityId: code,
      before: { permissions: before?.permissions },
      after: { permissions },
    });
  });
  return (await repository.listRoles(ctx.db)).find((role) => role.code === code);
}
