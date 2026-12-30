import { spawn } from "node:child_process";
import { join } from "node:path";

/** Kredensial lewat environment, bukan argumen: argumen proses bisa dilihat pengguna lain di server. */
function connectionEnv(databaseUrl: string): NodeJS.ProcessEnv {
  const url = new URL(databaseUrl);
  const { PATH, Path, SystemRoot, LD_LIBRARY_PATH } = process.env;
  const env: NodeJS.ProcessEnv = {
    PATH: PATH ?? Path,
    SystemRoot,
    LD_LIBRARY_PATH,
    PGHOST: url.hostname.replace(/^\[|\]$/g, ""),
    PGPORT: url.port || "5432",
    PGDATABASE: decodeURIComponent(url.pathname.slice(1)),
    PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password),
    PGSSLMODE: url.searchParams.get("sslmode") ?? undefined,
    PGCONNECT_TIMEOUT: "10",
  };
  return Object.fromEntries(Object.entries(env).filter(([, value]) => value !== undefined));
}

/** Menjalankan pg_dump atau pg_restore. `finished` menolak bila keluar dengan kode selain 0. */
export function runPgTool(tool: "pg_dump" | "pg_restore", args: string[], databaseUrl: string, binDir?: string) {
  const child = spawn(binDir ? join(binDir, tool) : tool, args, {
    env: connectionEnv(databaseUrl),
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true,
  });
  let stderr = "";
  child.stderr.setEncoding("utf8").on("data", (text: string) => {
    stderr = (stderr + text).slice(-4_000);
  });
  const finished = new Promise<void>((resolve, reject) => {
    child.once("error", (error) => reject(new Error(`${tool} tidak bisa dijalankan. Periksa PG_BIN_DIR.`, { cause: error })));
    child.once("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${tool} gagal (kode ${code}): ${stderr.trim().split("\n").slice(-3).join(" ")}`));
    });
  });
  return { child, finished };
}
