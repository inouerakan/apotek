import type { AppConfig } from "../config/env.js";
import type { Db } from "../db/client.js";
import { AppError } from "./errors.js";
import type { Permission } from "./permissions.js";

export interface Actor {
  userId: string;
  sessionId: string;
  username: string;
  displayName: string;
  roles: readonly string[];
  permissions: ReadonlySet<string>;
  /** Profil dokter yang terhubung ke akun ini, bila ada. */
  doctorId: string | null;
  mustChangePassword: boolean;
}

/** Semua yang dibutuhkan service, tanpa objek Fastify. */
export interface PublicContext {
  db: Db;
  config: AppConfig;
  now: Date;
  /** Tanggal kalender WIB saat request diterima. */
  today: string;
  requestId: string;
  ip: string | null;
  userAgent: string | null;
}

export interface Context extends PublicContext {
  actor: Actor;
}

export const can = (ctx: Context, permission: Permission) => ctx.actor.permissions.has(permission);

export function requirePermission(ctx: Context, permission: Permission) {
  if (!can(ctx, permission)) throw new AppError("FORBIDDEN", "Anda tidak memiliki izin untuk tindakan ini.");
}
