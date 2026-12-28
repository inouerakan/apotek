import { z } from "zod";
import { ALL_PERMISSIONS, ROLE_NAMES, type RoleCode } from "../../common/permissions.js";
import { pagination, queryFlag, requiredText, search } from "../../common/validation.js";

const roleCode = z.enum(Object.keys(ROLE_NAMES) as [RoleCode, ...RoleCode[]], "Role tidak dikenal.");
const roleList = z.array(roleCode).max(4).transform((codes) => [...new Set(codes)]);
const email = z
  .union([z.email("Format email tidak valid."), z.literal("")])
  .nullish()
  .transform((value) => (value === undefined ? undefined : value || null));

export const listUsersQuery = z.strictObject({ ...pagination, search, active: queryFlag.optional() });

export const createUserBody = z.strictObject({
  username: requiredText("Username", 40).regex(
    /^[a-z0-9][a-z0-9._-]{2,}$/i,
    "Username minimal 3 karakter: huruf, angka, titik, garis bawah, atau strip.",
  ),
  displayName: requiredText("Nama", 120),
  email,
  roles: roleList.default([]),
});

export const updateUserBody = z.strictObject({
  displayName: requiredText("Nama", 120).optional(),
  email,
  isActive: z.literal(true, "Gunakan aksi nonaktifkan untuk mematikan akun.").optional(),
});

export const setRolesBody = z.strictObject({ roles: roleList });

export const roleParams = z.strictObject({ code: roleCode });
export const setPermissionsBody = z.strictObject({
  permissions: z
    .array(z.enum(ALL_PERMISSIONS as [string, ...string[]], "Permission tidak dikenal."))
    .transform((codes) => [...new Set(codes)]),
});

export type CreateUserInput = z.output<typeof createUserBody>;
export type UpdateUserInput = z.output<typeof updateUserBody>;
