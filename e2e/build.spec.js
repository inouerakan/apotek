import { execFileSync } from "node:child_process";
import { readFile, readdir } from "node:fs/promises";
import process from "node:process";
import { expect, test } from "@playwright/test";
import { DIST } from "./settings.js";

test("build production tidak memuat kode atau data demo", async () => {
  const files = (await readdir(DIST, { recursive: true })).filter((name) => /\.(js|html|css)$/.test(name));
  expect(files.length).toBeGreaterThan(5);
  for (const name of files) {
    expect(await readFile(`${DIST}/${name}`, "utf8"), name).not.toMatch(/mock-pasien|Petugas Demo|apotek_demo|mode demo/);
  }
});

test("build production menolak driver MOCK dan API tanpa HTTPS", () => {
  const build = (env) => {
    try {
      execFileSync(process.execPath, ["node_modules/vite/bin/vite.js", "build", "--outDir", "e2e/.artifacts/tidak-boleh-jadi"], {
        env: { ...process.env, ALLOW_LOCAL_API: "", VITE_API_BASE_URL: "https://api.invalid/api/v1", ...env },
        stdio: "pipe",
      });
      return "";
    } catch (error) {
      return String(error.stderr) + String(error.stdout);
    }
  };
  expect(build({ VITE_DATA_DRIVER: "MOCK" })).toContain("hanya boleh memakai VITE_DATA_DRIVER=HTTP");
  expect(build({ VITE_API_BASE_URL: "http://api.invalid/api/v1" })).toContain("VITE_API_BASE_URL harus HTTPS");
  expect(build({ VITE_API_BASE_URL: "" })).toContain("VITE_API_BASE_URL wajib diisi");
});
