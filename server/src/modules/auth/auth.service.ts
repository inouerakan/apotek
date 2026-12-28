import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { audit } from "../../common/audit.js";
import type { Actor, Context, PublicContext } from "../../common/context.js";
import { AppError } from "../../common/errors.js";
import { inTransaction, type Tx } from "../../db/client.js";
import { users } from "../../db/schema/index.js";
import {
  findActor,
  findUserByUsername,
  insertSession,
  lockSessionByHash,
  revokeAllSessions,
  revokeFamily,
  revokeSession,
} from "./auth.repository.js";
import { hashPassword, verifyPassword } from "./passwords.js";
import type { LoginThrottle } from "./throttle.js";
import { hashRefreshToken, newRefreshToken, signAccessToken } from "./tokens.js";

/** Dua tab yang me-refresh hampir bersamaan bukan pencurian token. */
const ROTATION_GRACE_MS = 10_000;

export interface SessionTokens {
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
  actor: Actor;
}

export const profileDto = (actor: Actor) => ({
  id: actor.userId,
  username: actor.username,
  display_name: actor.displayName,
  roles: actor.roles,
  permissions: [...actor.permissions].sort(),
  doctor_id: actor.doctorId,
  must_change_password: actor.mustChangePassword,
});

const expired = () => new AppError("UNAUTHENTICATED", "Sesi berakhir. Silakan masuk kembali.");

async function openSession(
  tx: Tx,
  ctx: PublicContext,
  session: { userId: string; familyId: string; deviceLabel: string | null },
): Promise<SessionTokens> {
  const refreshToken = newRefreshToken();
  const refreshExpiresAt = new Date(ctx.now.getTime() + ctx.config.REFRESH_TOKEN_TTL * 1000);
  await insertSession(tx, {
    userId: session.userId,
    familyId: session.familyId,
    deviceLabel: session.deviceLabel,
    tokenHash: hashRefreshToken(ctx.config, refreshToken),
    expiresAt: refreshExpiresAt,
    createdAt: ctx.now,
  });
  const claims = { userId: session.userId, sessionId: session.familyId };
  const actor = await findActor(tx, claims, ctx.now);
  if (!actor) throw expired();
  return { accessToken: await signAccessToken(ctx.config, claims, ctx.now), refreshToken, refreshExpiresAt, actor };
}

export async function login(
  ctx: PublicContext,
  throttle: LoginThrottle,
  input: { username: string; password: string; deviceLabel?: string | null | undefined },
): Promise<SessionTokens> {
  const ip = ctx.ip ?? "unknown";
  const wait = throttle.blockedFor(ip, input.username, ctx.now.getTime());
  if (wait > 0) {
    throw new AppError("RATE_LIMITED", `Terlalu banyak percobaan masuk. Coba lagi dalam ${Math.ceil(wait / 60)} menit.`, {
      retryAfterSeconds: wait,
    });
  }

  const user = await findUserByUsername(ctx.db, input.username);
  const matches = await verifyPassword(user?.isActive ? user.passwordHash : null, input.password);
  if (!user || !matches) {
    throttle.recordFailure(ip, input.username, ctx.now.getTime());
    await audit(ctx.db, ctx, {
      action: "auth.login_failed",
      entityType: "user",
      entityId: user?.id ?? null,
      after: { username: input.username },
    });
    throw new AppError("UNAUTHENTICATED", "Username atau kata sandi salah.");
  }

  throttle.recordSuccess(ip, input.username);
  return inTransaction(ctx.db, async (tx) => {
    await tx.update(users).set({ lastLoginAt: ctx.now }).where(eq(users.id, user.id));
    const tokens = await openSession(tx, ctx, {
      userId: user.id,
      familyId: randomUUID(),
      deviceLabel: input.deviceLabel ?? null,
    });
    await audit(tx, ctx, { action: "auth.login", entityType: "user", entityId: user.id, actorUserId: user.id });
    return tokens;
  });
}

export async function refresh(ctx: PublicContext, refreshToken: string | null): Promise<SessionTokens> {
  if (!refreshToken) throw expired();
  const outcome = await inTransaction(ctx.db, async (tx): Promise<SessionTokens | null> => {
    const session = await lockSessionByHash(tx, hashRefreshToken(ctx.config, refreshToken));
    if (!session || session.expiresAt <= ctx.now) return null;

    if (session.revokedAt) {
      const replayed =
        session.revokedReason === "ROTATED" && ctx.now.getTime() - session.revokedAt.getTime() >= ROTATION_GRACE_MS;
      if (replayed) {
        // Token yang sudah ditukar dipakai lagi: anggap dicuri, matikan seluruh sesi turunannya.
        await revokeFamily(tx, session.familyId, "REUSED", ctx.now);
        await audit(tx, ctx, {
          action: "auth.refresh_reused",
          entityType: "user",
          entityId: session.userId,
          actorUserId: session.userId,
        });
      }
      return null;
    }

    await revokeSession(tx, session.id, "ROTATED", ctx.now);
    return openSession(tx, ctx, session);
  });
  if (!outcome) throw expired();
  return outcome;
}

/** Selalu berhasil, supaya pengguna tidak terjebak dalam keadaan masuk. */
export async function logout(ctx: PublicContext, refreshToken: string | null): Promise<void> {
  if (!refreshToken) return;
  await inTransaction(ctx.db, async (tx) => {
    const session = await lockSessionByHash(tx, hashRefreshToken(ctx.config, refreshToken));
    if (!session) return;
    await revokeFamily(tx, session.familyId, "LOGOUT", ctx.now);
    await audit(tx, ctx, {
      action: "auth.logout",
      entityType: "user",
      entityId: session.userId,
      actorUserId: session.userId,
    });
  });
}

export async function logoutAll(ctx: Context) {
  return inTransaction(ctx.db, async (tx) => {
    const revoked = await revokeAllSessions(tx, ctx.actor.userId, "LOGOUT_ALL", ctx.now);
    await audit(tx, ctx, { action: "auth.logout_all", entityType: "user", entityId: ctx.actor.userId });
    return { revoked_sessions: revoked };
  });
}

export async function changePassword(ctx: Context, input: { currentPassword: string; newPassword: string }) {
  const user = await findUserByUsername(ctx.db, ctx.actor.username);
  if (!user || !(await verifyPassword(user.passwordHash, input.currentPassword))) {
    throw new AppError("VALIDATION_ERROR", "Kata sandi saat ini salah.", {
      fields: { currentPassword: "Kata sandi saat ini salah." },
    });
  }
  if (input.currentPassword === input.newPassword) {
    throw new AppError("VALIDATION_ERROR", "Kata sandi baru harus berbeda.", {
      fields: { newPassword: "Harus berbeda dari kata sandi saat ini." },
    });
  }
  const passwordHash = await hashPassword(input.newPassword);
  await inTransaction(ctx.db, async (tx) => {
    await tx
      .update(users)
      .set({ passwordHash, mustChangePassword: false, updatedAt: ctx.now })
      .where(eq(users.id, user.id));
    await revokeAllSessions(tx, user.id, "PASSWORD_CHANGED", ctx.now, ctx.actor.sessionId);
    await audit(tx, ctx, { action: "auth.password_changed", entityType: "user", entityId: user.id });
  });
}
