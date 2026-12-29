import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { AppError } from "../../common/errors.js";
import { defineRoutes } from "../../common/route.js";
import { optionalText, requiredText } from "../../common/validation.js";
import * as service from "./auth.service.js";
import { newPassword } from "./passwords.js";
import { LoginThrottle } from "./throttle.js";

const COOKIE = "apotek_refresh";

const loginBody = z.strictObject({
  username: requiredText("Username", 60),
  password: z.string({ error: "Kata sandi wajib diisi." }).min(1, "Kata sandi wajib diisi.").max(128),
  deviceLabel: optionalText("Nama perangkat", 80),
});
const refreshBody = z.strictObject({ refreshToken: z.string().max(200).optional() });
const changePasswordBody = z.strictObject({
  currentPassword: z.string().min(1, "Kata sandi saat ini wajib diisi.").max(128),
  newPassword,
});

export function authRoutes(app: FastifyInstance) {
  const route = defineRoutes(app, "Autentikasi");
  const { config } = app.deps;
  const throttle = new LoginThrottle(config.LOGIN_MAX_ATTEMPTS);
  const cookieOptions = {
    path: `${config.API_PREFIX}/auth`,
    httpOnly: true,
    sameSite: "strict",
    secure: config.NODE_ENV === "production",
  } as const;

  /**
   * Aplikasi native menyimpan refresh token di brankas OS dan mengirimnya lewat body.
   * Browser memakai cookie; header khusus memaksa preflight CORS sehingga situs lain tidak bisa memicunya (CSRF).
   */
  function clientType(request: FastifyRequest): "web" | "native" {
    const type = request.headers["x-client-type"];
    const { origin } = request.headers;
    if (type !== "web" && type !== "native") {
      throw new AppError("VALIDATION_ERROR", "Header X-Client-Type wajib diisi (web atau native).");
    }
    if (origin && !config.APP_ORIGIN.includes(origin)) throw new AppError("FORBIDDEN", "Origin tidak diizinkan.");
    return type;
  }

  function deliver(request: FastifyRequest, reply: FastifyReply, tokens: service.SessionTokens) {
    const native = clientType(request) === "native";
    if (!native) reply.setCookie(COOKIE, tokens.refreshToken, { ...cookieOptions, expires: tokens.refreshExpiresAt });
    return {
      access_token: tokens.accessToken,
      expires_in: config.ACCESS_TOKEN_TTL,
      ...(native ? { refresh_token: tokens.refreshToken } : {}),
      user: service.profileDto(tokens.actor),
    };
  }

  const presentedToken = (request: FastifyRequest, body: { refreshToken?: string | undefined }) =>
    (clientType(request) === "native" ? body.refreshToken : request.cookies[COOKIE]) ?? null;

  route({
    method: "POST",
    url: "/auth/login",
    access: "public",
    summary: "Masuk dengan username dan kata sandi",
    body: loginBody,
    handler: async ({ ctx, body, request, reply }) => {
      clientType(request);
      return deliver(request, reply, await service.login(ctx, throttle, body));
    },
  });

  route({
    method: "POST",
    url: "/auth/refresh",
    access: "public",
    summary: "Menukar refresh token (sekali pakai) dengan sesi baru",
    body: refreshBody,
    handler: async ({ ctx, body, request, reply }) =>
      deliver(request, reply, await service.refresh(ctx, presentedToken(request, body))),
  });

  route({
    method: "POST",
    url: "/auth/logout",
    access: "public",
    summary: "Mengakhiri sesi perangkat ini",
    body: refreshBody,
    handler: async ({ ctx, body, request, reply }) => {
      await service.logout(ctx, presentedToken(request, body));
      reply.clearCookie(COOKIE, cookieOptions);
    },
  });

  route({
    method: "POST",
    url: "/auth/logout-all",
    access: "authenticated",
    summary: "Mengakhiri sesi di semua perangkat",
    allowPendingPassword: true,
    handler: ({ ctx }) => service.logoutAll(ctx),
  });

  route({
    method: "GET",
    url: "/auth/me",
    access: "authenticated",
    summary: "Profil, role, dan permission pengguna",
    allowPendingPassword: true,
    handler: ({ ctx }) => service.profileDto(ctx.actor),
  });

  route({
    method: "POST",
    url: "/auth/change-password",
    access: "authenticated",
    summary: "Mengganti kata sandi sendiri",
    allowPendingPassword: true,
    body: changePasswordBody,
    handler: ({ ctx, body }) => service.changePassword(ctx, body),
  });
}
