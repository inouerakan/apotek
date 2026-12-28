import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import type { FastifyInstance } from "fastify";

const REQUESTS_PER_MINUTE = 600;

export async function installHttpSecurity(app: FastifyInstance) {
  await app.register(helmet);
  await app.register(cors, {
    origin: app.deps.config.APP_ORIGIN,
    credentials: true,
    methods: ["GET", "POST", "PATCH", "PUT"],
    allowedHeaders: ["Authorization", "Content-Type", "Idempotency-Key", "X-Client-Type"],
    exposedHeaders: ["Content-Disposition", "Retry-After"],
    maxAge: 600,
  });
  await app.register(cookie);
  // Penghitung di memori cukup karena API berjalan sebagai satu proses.
  await app.register(rateLimit, { max: REQUESTS_PER_MINUTE, timeWindow: "1 minute" });

  // Respons berisi data pasien dan transaksi; tidak boleh tersimpan di cache perantara.
  app.addHook("onSend", async (_request, reply) => {
    reply.header("Cache-Control", "no-store");
  });
}
