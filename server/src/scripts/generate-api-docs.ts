import { writeFile } from "node:fs/promises";
import { buildApp } from "../app.js";
import { renderApiDocs } from "../common/api-docs.js";
import { loadConfig } from "../config/env.js";
import { createDatabase } from "../db/client.js";

/** Rute dibaca dari aplikasi yang sebenarnya; database tidak disentuh. */
const config = loadConfig({
  NODE_ENV: "test",
  LOG_LEVEL: "silent",
  DATABASE_URL: "postgresql://docs@127.0.0.1/docs",
  ACCESS_TOKEN_SECRET: "x".repeat(32),
  REFRESH_TOKEN_SECRET: "y".repeat(32),
});
const database = createDatabase(config.DATABASE_URL);
const app = await buildApp({ config, database });
await app.ready();
const target = new URL("../../../docs/API.md", import.meta.url);
await writeFile(target, renderApiDocs(app.routeTable), "utf8");
console.log(`docs/API.md: ${app.routeTable.length} endpoint`);
await app.close();
await database.close();
