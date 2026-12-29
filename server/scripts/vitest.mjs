// VS Code di Windows membuka terminal dengan huruf drive kecil (d:\). Vitest lalu termuat dua kali dan semua
// tes gagal dengan "failed to find the runner". Jalankan selalu dari path kanonis. Dipakai juga oleh tes frontend.
import { spawnSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";

const cwd = realpathSync.native(process.cwd());
const cli = join(cwd, "node_modules", "vitest", "vitest.mjs");
const { status } = spawnSync(process.execPath, [cli, ...process.argv.slice(2)], { cwd, stdio: "inherit" });
process.exit(status ?? 1);
