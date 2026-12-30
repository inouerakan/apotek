import { inArray, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { ALL_PERMISSIONS, PERMISSIONS, ROLE_DEFAULTS, ROLE_NAMES, type RoleCode } from "../common/permissions.js";
import * as schema from "./schema/index.js";

const { permissions, pharmacySettings, rolePermissions, roles, units } = schema;

/** Satuan umum. Presisi 0 = hanya bilangan bulat; admin dapat mengubahnya. */
const UNITS: [code: string, name: string, precision?: number][] = [
  ["Tab", "Tablet"],
  ["Kap", "Kapsul"],
  ["Strip", "Strip"],
  ["Box", "Box"],
  ["Btl", "Botol"],
  ["Tube", "Tube"],
  ["Sach", "Sachet"],
  ["Amp", "Ampul"],
  ["Vial", "Vial"],
  ["Pcs", "Buah"],
  ["mL", "Mililiter", 3],
  ["g", "Gram", 3],
];

/** Data yang harus ada agar aplikasi berjalan. Tidak menimpa perubahan yang dibuat admin. */
export async function seedReference(db: NodePgDatabase<typeof schema>) {
  await db.transaction(async (tx) => {
    const newRoles = await tx
      .insert(roles)
      .values(Object.entries(ROLE_NAMES).map(([code, name]) => ({ code, name })))
      .onConflictDoNothing()
      .returning({ code: roles.code });
    const newPermissions = await tx
      .insert(permissions)
      .values(Object.entries(PERMISSIONS).map(([code, description]) => ({ code, description })))
      .onConflictDoNothing()
      .returning({ code: permissions.code });

    const roleIds = new Map((await tx.select().from(roles)).map((row) => [row.code, row.id]));
    const permissionIds = new Map(
      (await tx.select().from(permissions).where(inArray(permissions.code, ALL_PERMISSIONS))).map((row) => [
        row.code,
        row.id,
      ]),
    );
    const freshRoles = new Set(newRoles.map((row) => row.code));
    const freshPermissions = new Set(newPermissions.map((row) => row.code));

    const grants = (Object.keys(ROLE_DEFAULTS) as RoleCode[]).flatMap((role) =>
      ROLE_DEFAULTS[role]
        .filter((code) => role === "ADMIN" || freshRoles.has(role) || freshPermissions.has(code))
        .map((code) => ({ roleId: roleIds.get(role)!, permissionId: permissionIds.get(code)! })),
    );
    await tx.insert(rolePermissions).values(grants).onConflictDoNothing();

    await tx
      .insert(units)
      .values(UNITS.map(([code, name, precisionScale = 0]) => ({ code, name, precisionScale })))
      .onConflictDoNothing();

    // Hanya nama apotek yang diketahui. Alamat, izin, dan apoteker wajib diisi owner.
    await tx.execute(sql`
      insert into ${pharmacySettings} (pharmacy_name)
      select 'Apotek Mandala Medika' where not exists (select 1 from ${pharmacySettings})
    `);
  });
}
