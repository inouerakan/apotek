import type { FastifyInstance } from "fastify";
import { AppError } from "../common/errors.js";
import { findActor } from "../modules/auth/auth.repository.js";
import { verifyAccessToken } from "../modules/auth/tokens.js";

export function installAuthentication(app: FastifyInstance) {
  app.decorate("authenticate", async (request) => {
    const [scheme, token] = request.headers.authorization?.split(" ") ?? [];
    const now = app.deps.clock();
    const claims = scheme === "Bearer" && token ? await verifyAccessToken(app.deps.config, token, now) : null;
    const actor = claims && (await findActor(app.deps.database.db, claims, now));
    if (!actor) throw new AppError("UNAUTHENTICATED", "Sesi berakhir. Silakan masuk kembali.");
    return actor;
  });
}
