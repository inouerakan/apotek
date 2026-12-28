import { buildApp } from "./app.js";
import { loadConfig } from "./config/env.js";
import { createDatabase } from "./db/client.js";
import { failInterruptedExports } from "./modules/exports/exports.service.js";

const config = loadConfig();
const database = createDatabase(config.DATABASE_URL, {
  max: config.DB_POOL_MAX,
  onError: (error) => app.log.error({ err: error }, "koneksi database terputus"),
});
const app = await buildApp({ config, database });
await failInterruptedExports(database.db, new Date());

let closing = false;
async function shutdown(signal: string) {
  if (closing) return;
  closing = true;
  app.log.info({ signal }, "menghentikan server");
  await app.close();
  await database.close();
}
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));

await app.listen({ port: config.PORT, host: config.HOST });
