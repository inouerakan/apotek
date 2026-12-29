import { createHmac, randomBytes } from "node:crypto";
import { jwtVerify, SignJWT } from "jose";
import type { AppConfig } from "../../config/env.js";

const ISSUER = "apotek-api";
const AUDIENCE = "apotek-app";

interface AccessClaims {
  userId: string;
  sessionId: string;
}

const secret = (config: AppConfig) => new TextEncoder().encode(config.ACCESS_TOKEN_SECRET);

export function signAccessToken(config: AppConfig, claims: AccessClaims, now: Date): Promise<string> {
  const issuedAt = Math.floor(now.getTime() / 1000);
  return new SignJWT({ sid: claims.sessionId })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(claims.userId)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt(issuedAt)
    .setExpirationTime(issuedAt + config.ACCESS_TOKEN_TTL)
    .sign(secret(config));
}

export async function verifyAccessToken(config: AppConfig, token: string, now: Date): Promise<AccessClaims | null> {
  try {
    const { payload } = await jwtVerify(token, secret(config), {
      algorithms: ["HS256"],
      issuer: ISSUER,
      audience: AUDIENCE,
      currentDate: now,
    });
    if (typeof payload.sub !== "string" || typeof payload.sid !== "string") return null;
    return { userId: payload.sub, sessionId: payload.sid };
  } catch {
    return null;
  }
}

export const newRefreshToken = () => randomBytes(32).toString("base64url");

/** Hanya hash yang disimpan; tanpa secret server, isi tabel tidak bisa dipakai untuk masuk. */
export const hashRefreshToken = (config: AppConfig, token: string) =>
  createHmac("sha256", config.REFRESH_TOKEN_SECRET).update(token).digest("hex");
