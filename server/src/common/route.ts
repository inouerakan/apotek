import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type { AppConfig } from "../config/env.js";
import type { Database } from "../db/client.js";
import type { JobQueue } from "../jobs/queue.js";
import type { Actor, Context, PublicContext } from "./context.js";
import { toWibDate } from "./dates.js";
import { AppError } from "./errors.js";
import { hashRequest, type IdempotencyInput } from "./idempotency.js";
import type { Permission } from "./permissions.js";
import { camelizeKeys, Page, parse } from "./validation.js";

/** `public`, cukup login, satu permission, atau salah satu dari beberapa permission. */
export type Access = "public" | "authenticated" | Permission | { anyOf: readonly Permission[] };

export interface RouteInfo {
  method: string;
  url: string;
  access: Access;
  summary: string;
  tag: string;
  idempotent: boolean;
  query: z.ZodType | undefined;
  body: z.ZodType | undefined;
}

export interface AppDeps {
  config: AppConfig;
  database: Database;
  clock: () => Date;
  /** Pekerjaan berat di luar siklus request. */
  queue: JobQueue;
}

declare module "fastify" {
  interface FastifyInstance {
    deps: AppDeps;
    routeTable: RouteInfo[];
    authenticate: (request: FastifyRequest) => Promise<Actor>;
  }
  interface FastifyContextConfig {
    access?: Access;
  }
}

type Any = z.ZodType;

interface HandlerInput<P extends Any, Q extends Any, B extends Any, C> {
  params: z.output<P>;
  query: z.output<Q>;
  body: z.output<B>;
  ctx: C;
  idempotency: IdempotencyInput;
  request: FastifyRequest;
  reply: FastifyReply;
}

interface RouteSpec<P extends Any, Q extends Any, B extends Any, A extends Access> {
  method: "GET" | "POST" | "PATCH" | "PUT";
  url: string;
  access: A;
  summary: string;
  params?: P;
  query?: Q;
  body?: B;
  /** Default 200. */
  status?: number;
  /** Mewajibkan header Idempotency-Key. */
  idempotent?: boolean;
  /** Tetap boleh dipakai saat pengguna wajib mengganti kata sandi. */
  allowPendingPassword?: boolean;
  /** Batas isi permintaan dalam byte untuk endpoint berkas. Hak akses diperiksa sebelum isinya dibaca. */
  bodyLimit?: number;
  handler: (input: HandlerInput<P, Q, B, A extends "public" ? PublicContext : Context>) => unknown;
}

const empty = z.strictObject({});
const IDEMPOTENCY_KEY = /^[\w-]{16,128}$/;

export function publicContext(app: FastifyInstance, request: FastifyRequest): PublicContext {
  const now = app.deps.clock();
  return {
    db: app.deps.database.db,
    config: app.deps.config,
    now,
    today: toWibDate(now),
    requestId: request.id,
    ip: request.ip,
    userAgent: request.headers["user-agent"] ?? null,
  };
}

function authorize(actor: Actor, access: Access, allowPendingPassword: boolean) {
  if (actor.mustChangePassword && !allowPendingPassword) {
    throw new AppError("PASSWORD_CHANGE_REQUIRED", "Ganti kata sandi sementara Anda terlebih dahulu.");
  }
  if (access === "authenticated" || access === "public") return;
  const accepted = typeof access === "string" ? [access] : access.anyOf;
  if (!accepted.some((permission) => actor.permissions.has(permission))) {
    throw new AppError("FORBIDDEN", "Anda tidak memiliki izin untuk tindakan ini.");
  }
}

function idempotencyFrom(request: FastifyRequest, actor: Actor, body: unknown): IdempotencyInput {
  const key = request.headers["idempotency-key"];
  if (typeof key !== "string" || !IDEMPOTENCY_KEY.test(key)) {
    throw new AppError("VALIDATION_ERROR", "Header Idempotency-Key wajib diisi (16–128 karakter).");
  }
  // Pengguna ikut di-hash: kunci milik orang lain tidak bisa dipakai untuk membaca hasilnya.
  return { key, requestHash: hashRequest([actor.userId, request.method, request.url, body]) };
}

const withoutBlanks = (query: unknown) =>
  Object.fromEntries(Object.entries(query as Record<string, unknown>).filter(([, value]) => value !== ""));

/**
 * Satu-satunya cara mendaftarkan endpoint. Memastikan setiap endpoint punya aturan akses, validasi Zod,
 * dan bentuk respons yang sama.
 */
export function defineRoutes(app: FastifyInstance, tag: string) {
  return function route<
    A extends Access,
    P extends Any = typeof empty,
    Q extends Any = typeof empty,
    B extends Any = typeof empty,
  >(spec: RouteSpec<P, Q, B, A>) {
    app.routeTable.push({
      method: spec.method,
      url: `${app.prefix}${spec.url}`,
      access: spec.access,
      summary: spec.summary,
      tag,
      idempotent: spec.idempotent ?? false,
      query: spec.query,
      body: spec.body,
    });

    app.route({
      method: spec.method,
      url: spec.url,
      config: { access: spec.access },
      ...(spec.bodyLimit
        ? {
            bodyLimit: spec.bodyLimit,
            onRequest: async (request: FastifyRequest) => authorize(await app.authenticate(request), spec.access, false),
          }
        : {}),
      handler: async (request, reply) => {
        const base = publicContext(app, request);
        let actor: Actor | undefined;
        if (spec.access !== "public") {
          actor = await app.authenticate(request);
          authorize(actor, spec.access, spec.allowPendingPassword ?? false);
        }
        const rawBody = camelizeKeys(request.body ?? {});
        const result = await spec.handler({
          params: parse(spec.params ?? empty, request.params) as z.output<P>,
          query: parse(spec.query ?? empty, withoutBlanks(request.query)) as z.output<Q>,
          body: parse(spec.body ?? empty, rawBody) as z.output<B>,
          ctx: (actor ? { ...base, actor } : base) as A extends "public" ? PublicContext : Context,
          idempotency: spec.idempotent && actor ? idempotencyFrom(request, actor, rawBody) : { key: "", requestHash: "" },
          request,
          reply,
        });
        if (reply.sent || result === reply) return reply;

        reply.code(spec.status ?? 200);
        if (result instanceof Page) {
          return {
            ok: true,
            data: result.items as unknown[],
            meta: {
              requestId: request.id,
              page: result.page,
              pageSize: result.pageSize,
              total: result.total,
              totalPages: Math.max(1, Math.ceil(result.total / result.pageSize)),
            },
          };
        }
        return { ok: true, data: result ?? null, meta: { requestId: request.id } };
      },
    });
  };
}
