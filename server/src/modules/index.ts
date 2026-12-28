import type { FastifyInstance } from "fastify";
import { auditRoutes } from "./audit/audit.routes.js";
import { authRoutes } from "./auth/auth.routes.js";
import { userRoutes } from "./users/users.routes.js";

export function registerModules(api: FastifyInstance) {
  authRoutes(api);
  userRoutes(api);
  auditRoutes(api);
}
