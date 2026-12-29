// `tsc` tidak menyalin file SQL, padahal migration dibutuhkan saat runtime.
import { cpSync, rmSync } from "node:fs";

const from = new URL("../src/db/migrations/", import.meta.url);
const to = new URL("../dist/db/migrations/", import.meta.url);
rmSync(to, { recursive: true, force: true });
cpSync(from, to, { recursive: true });
