import { and, eq, gt, isNull, sql } from "drizzle-orm";
import type { Actor } from "../../common/context.js";
import type { Executor } from "../../db/client.js";
import { refreshSessions, users } from "../../db/schema/index.js";

interface ActorRow extends Record<string, unknown> {
  username: string;
  display_name: string;
  must_change_password: boolean;
  doctor_id: string | null;
  roles: string[];
  permissions: string[];
}

/** Null bila akun nonaktif atau sesinya sudah dicabut, sehingga pencabutan berlaku seketika. */
export async function findActor(
  db: Executor,
  claims: { userId: string; sessionId: string },
  now: Date,
): Promise<Actor | null> {
  const result = await db.execute<ActorRow>(sql`
    select u.username, u.display_name, u.must_change_password,
      (select d.id from doctors d where d.user_id = u.id and d.is_active) as doctor_id,
      array(select r.code from user_roles ur join roles r on r.id = ur.role_id
            where ur.user_id = u.id order by r.code) as roles,
      array(select distinct p.code from user_roles ur
            join role_permissions rp on rp.role_id = ur.role_id
            join permissions p on p.id = rp.permission_id
            where ur.user_id = u.id) as permissions
    from users u
    where u.id = ${claims.userId} and u.is_active
      and exists (
        select 1 from refresh_sessions s
        where s.family_id = ${claims.sessionId} and s.user_id = u.id
          and s.revoked_at is null and s.expires_at > ${now.toISOString()}::timestamptz
      )
  `);
  const row = result.rows[0];
  if (!row) return null;
  return {
    userId: claims.userId,
    sessionId: claims.sessionId,
    username: row.username,
    displayName: row.display_name,
    roles: row.roles,
    permissions: new Set(row.permissions),
    doctorId: row.doctor_id,
    mustChangePassword: row.must_change_password,
  };
}

export async function findUserByUsername(db: Executor, username: string) {
  const [user] = await db.select().from(users).where(eq(sql`lower(${users.username})`, username.toLowerCase()));
  return user ?? null;
}

export async function insertSession(
  db: Executor,
  session: {
    userId: string;
    familyId: string;
    tokenHash: string;
    deviceLabel: string | null;
    expiresAt: Date;
    createdAt: Date;
  },
) {
  await db.insert(refreshSessions).values(session);
}

/** Mengunci baris agar dua rotasi bersamaan tidak sama-sama berhasil. */
export async function lockSessionByHash(db: Executor, tokenHash: string) {
  const [session] = await db.select().from(refreshSessions).where(eq(refreshSessions.tokenHash, tokenHash)).for("update");
  return session ?? null;
}

export async function revokeSession(db: Executor, id: string, reason: string, now: Date) {
  await db
    .update(refreshSessions)
    .set({ revokedAt: now, revokedReason: reason, lastUsedAt: now })
    .where(eq(refreshSessions.id, id));
}

export async function revokeFamily(db: Executor, familyId: string, reason: string, now: Date) {
  await db
    .update(refreshSessions)
    .set({ revokedAt: now, revokedReason: reason })
    .where(and(eq(refreshSessions.familyId, familyId), isNull(refreshSessions.revokedAt)));
}

export async function revokeAllSessions(
  db: Executor,
  userId: string,
  reason: string,
  now: Date,
  exceptFamily?: string,
): Promise<number> {
  const revoked = await db
    .update(refreshSessions)
    .set({ revokedAt: now, revokedReason: reason })
    .where(
      and(
        eq(refreshSessions.userId, userId),
        isNull(refreshSessions.revokedAt),
        gt(refreshSessions.expiresAt, now),
        exceptFamily ? sql`${refreshSessions.familyId} <> ${exceptFamily}` : undefined,
      ),
    )
    .returning({ id: refreshSessions.id });
  return revoked.length;
}
