import { randomUUID } from "node:crypto";
import fastify, { type FastifyInstance, type FastifyServerOptions } from "fastify";
import type { AppDeps } from "./common/route.js";
import type { AppConfig } from "./config/env.js";
import { JobQueue } from "./jobs/queue.js";
import { registerModules } from "./modules/index.js";
import { healthRoutes } from "./modules/health/health.routes.js";
import { installAuthentication } from "./plugins/auth.js";
import { installErrorHandling } from "./plugins/errors.js";
import { installHttpSecurity } from "./plugins/http.js";

function loggerOptions(config: AppConfig): FastifyServerOptions["logger"] {
  if (config.LOG_LEVEL === "silent") return false;
  return {
    level: config.LOG_LEVEL,
    redact: ["req.headers.authorization", "req.headers.cookie", 'res.headers["set-cookie"]'],
    serializers: {
      // Query string bisa berisi nama pasien; hanya path yang dicatat.
      req: (request) => ({ method: request.method, path: request.url?.split("?")[0], ip: request.ip }),
    },
    ...(config.NODE_ENV === "development" ? { transport: { target: "pino-pretty" } } : {}),
  };
}

export async function buildApp(deps: Omit<AppDeps, "clock" | "queue"> & { clock?: () => Date }): Promise<FastifyInstance> {
  const { config } = deps;
  const app = fastify({
    logger: loggerOptions(config),
    genReqId: () => randomUUID(),
    trustProxy: config.TRUSTED_PROXIES ?? false,
    exposeHeadRoutes: false,
    bodyLimit: 512 * 1024,
  });
  const queue = new JobQueue((job, error) => app.log.error({ err: error, job }, "pekerjaan latar belakang gagal"));
  app.addHook("onClose", () => queue.close());
  app.decorate("deps", { clock: () => new Date(), ...deps, queue });
  app.decorate("routeTable", []);

  // Endpoint tanpa aturan akses adalah kesalahan pemrograman, bukan sesuatu yang boleh lolos ke production.
  app.addHook("onRoute", (route) => {
    if (route.method !== "OPTIONS" && route.config?.access === undefined) {
      throw new Error(`Route ${String(route.method)} ${route.url} belum menyatakan aturan akses.`);
    }
  });

  installErrorHandling(app);
  installAuthentication(app);
  await installHttpSecurity(app);
  await app.register(async (root) => healthRoutes(root));
  await app.register(async (api) => registerModules(api), { prefix: config.API_PREFIX });
  return app;
}
