import { BlockList } from "node:net";
import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import type { FastifyInstance } from "fastify";

/** Sambungan dari luar jaringan yang diizinkan diputus sebelum permintaannya dibaca. */
function restrictClients(app: FastifyInstance) {
  const networks = app.deps.config.ALLOWED_CLIENTS;
  if (networks.length === 0) return;
  const allowed = new BlockList();
  for (const network of networks) {
    const [address, prefix] = network.split("/") as [string, string];
    allowed.addSubnet(address, Number(prefix));
  }
  app.server.on("connection", (socket) => {
    if (!allowed.check(socket.remoteAddress ?? "")) socket.destroy();
  });
}

export async function installHttpSecurity(app: FastifyInstance) {
  restrictClients(app);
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
  await app.register(rateLimit, { max: app.deps.config.RATE_LIMIT_PER_MINUTE, timeWindow: "1 minute" });

  // Respons berisi data pasien dan transaksi; tidak boleh tersimpan di cache perantara.
  app.addHook("onSend", async (_request, reply) => {
    reply.header("Cache-Control", "no-store");
  });
}
