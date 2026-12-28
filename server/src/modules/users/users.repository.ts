import { eq, inArray, sql } from "drizzle-orm";
import type { Executor, Tx } from "../../db/client.js";
import { permissions, rolePermissions, roles, userRoles, users } from "../../db/schema/index.js";

export interface UserRow extends Record<string, unknown> {
  id: string;
  username: string;
  display_name: string;
  email: string | null;
  is_active: boolean;
  must_change_password: boolean;
  last_login_at: string | null;
  created_at: string;
  roles: string[];
  permissions: string[];
  doctor_id: string | null;
  doctor_name: string | null;
  total: number;
}

const selectUsers = sql`
  select u.id, u.username, u.display_name, u.email, u.is_active, u.must_change_password,
    to_json(u.last_login_at) #>> '{}' as last_login_at, to_json(u.created_at) #>> '{}' as created_at,
    array(select r.code from user_roles ur join roles r on r.id = ur.role_id where ur.user_id = u.id order by r.code) as roles,
    array(select distinct p.code from user_roles ur
          join role_permissions rp on rp.role_id = ur.role_id
          join permissions p on p.id = rp.permission_id where ur.user_id = u.id) as permissions,
    d.id as doctor_id, d.name as doctor_name, (count(*) over())::int as total
  from users u left join doctors d on d.user_id = u.id
`;

export async function listUsers(
  db: Executor,
  filter: { search?: string | undefined; active?: boolean | undefined; page: number; pageSize: number },
) {
  const pattern = filter.search ? `%${filter.search}%` : null;
  const result = await db.execute<UserRow>(sql`
    ${selectUsers}
    where (${pattern}::text is null or u.username ilike ${pattern} or u.display_name ilike ${pattern})
      and (${filter.active ?? null}::boolean is null or u.is_active = ${filter.active ?? null})
    order by u.is_active desc, lower(u.display_name), u.id
    limit ${filter.pageSize} offset ${(filter.page - 1) * filter.pageSize}
  `);
  return { rows: result.rows, total: result.rows[0]?.total ?? 0 };
}

export async function findUser(db: Executor, id: string) {
  const result = await db.execute<UserRow>(sql`${selectUsers} where u.id = ${id}`);
  return result.rows[0] ?? null;
}

export async function listRoles(db: Executor) {
  const result = await db.execute<{ code: string; name: string; permissions: string[]; user_count: number }>(sql`
    select r.code, r.name,
      array(select p.code from role_permissions rp join permissions p on p.id = rp.permission_id
            where rp.role_id = r.id order by p.code) as permissions,
      (select count(*)::int from user_roles ur join users u on u.id = ur.user_id
       where ur.role_id = r.id and u.is_active) as user_count
    from roles r order by array_position(array['ADMIN', 'PHARMACIST', 'CASHIER', 'DOCTOR'], r.code)
  `);
  return result.rows;
}

export async function replaceUserRoles(tx: Tx, userId: string, codes: readonly string[]) {
  await tx.delete(userRoles).where(eq(userRoles.userId, userId));
  if (codes.length === 0) return;
  const rows = await tx.select({ id: roles.id }).from(roles).where(inArray(roles.code, [...codes]));
  await tx.insert(userRoles).values(rows.map((role) => ({ userId, roleId: role.id })));
}

export async function replaceRolePermissions(tx: Tx, roleCode: string, codes: readonly string[]) {
  const [role] = await tx.select({ id: roles.id }).from(roles).where(eq(roles.code, roleCode));
  if (!role) return;
  await tx.delete(rolePermissions).where(eq(rolePermissions.roleId, role.id));
  if (codes.length === 0) return;
  const rows = await tx.select({ id: permissions.id }).from(permissions).where(inArray(permissions.code, [...codes]));
  await tx.insert(rolePermissions).values(rows.map((permission) => ({ roleId: role.id, permissionId: permission.id })));
}

/** Mengunci role ADMIN agar dua admin tidak bisa saling mencopot pada saat yang sama. */
export async function countOtherActiveAdmins(tx: Tx, userId: string): Promise<number> {
  await tx.select({ id: roles.id }).from(roles).where(eq(roles.code, "ADMIN")).for("update");
  const result = await tx.execute<{ count: number }>(sql`
    select count(*)::int as count
    from ${users} u join ${userRoles} ur on ur.user_id = u.id join ${roles} r on r.id = ur.role_id
    where r.code = 'ADMIN' and u.is_active and u.id <> ${userId}
  `);
  return result.rows[0]?.count ?? 0;
}
