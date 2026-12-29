/**
 * Server UAT di laptop, untuk dicoba dari ponsel di Wi-Fi yang sama (docs/UAT-ANDROID.md). Semua datanya fiktif.
 *
 *   npm run uat                      menyiapkan bila perlu, lalu menyalakan PostgreSQL, API, dan web. Ctrl+C mematikan
 *   npm run uat -- reset             sama, dengan data dikembalikan seperti awal
 *   npm run uat -- firewall          Windows Firewall menolak alamat di luar Wi-Fi ini (meminta izin administrator)
 *   npm run uat -- firewall hapus    mencabut aturan itu setelah UAT selesai
 *
 * PostgreSQL 17 dicari di PG_BIN_DIR, lalu di Program Files. Database, kunci, kata sandi, dan APK ada di server/var/uat,
 * yang diabaikan Git.
 */
import { spawn, spawnSync } from "node:child_process";
import { randomBytes, randomInt } from "node:crypto";
import { createSocket } from "node:dgram";
import { once } from "node:events";
import { createReadStream, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { get } from "node:http";
import { BlockList } from "node:net";
import { networkInterfaces } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { build, preview } from "vite";

const API_PORT = 8080; // Tertulis juga di APK UAT.
const WEB_PORT = 8081;
const DB_PORT = 55433;
const DATABASE = "apotek_uat";
const server = fileURLToPath(new URL("../server/", import.meta.url));
const firewallScript = fileURLToPath(new URL("uat-firewall.ps1", import.meta.url));
const home = join(server, "var/uat");
const data = join(home, "pgdata");
const web = join(home, "web");
const apk = join(home, "mandala-medika-uat.apk");
const settingsFile = join(home, "uat.json");
const backupKey = join(home, "backup-key.txt");

let settings;
let api;
let stopping = false;

/** Ctrl+C juga sampai ke API, yang menyelesaikan permintaan terakhirnya sebelum database dimatikan. */
async function stop(code) {
  if (stopping) return;
  stopping = true;
  if (api?.exitCode === null) await Promise.race([once(api, "exit"), sleep(5_000)]);
  api?.kill();
  if (settings) spawnSync(join(settings.pgBin, "pg_ctl"), ["-D", data, "-m", "fast", "-w", "stop"], { stdio: "ignore" });
  process.exit(code);
}
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, () => stop(0));
process.on("uncaughtException", (error) => {
  console.error(`\n${error.message}${error.cause ? `\n${error.cause.message}` : ""}`);
  void stop(1);
});

function run(command, args, options) {
  const { status, error } = spawnSync(command, args, { stdio: "inherit", ...options });
  if (status !== 0) throw new Error(`Gagal menjalankan ${command}.`, { cause: error });
}

/** Alamat laptop di jaringan yang dipakai untuk keluar. connect() UDP hanya memilih rute, tidak mengirim apa pun. */
async function findLan() {
  const socket = createSocket("udp4");
  socket.connect(9, "192.0.2.1");
  await once(socket, "connect").catch(() => {
    throw new Error("Laptop tidak tersambung ke jaringan. Sambungkan ke Wi-Fi lebih dulu.");
  });
  const { address } = socket.address();
  socket.close();
  if (!/^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(address)) {
    throw new Error(`${address} bukan alamat Wi-Fi lokal. Matikan VPN, lalu coba lagi.`);
  }
  const { netmask } = Object.values(networkInterfaces()).flat().find((item) => item.address === address);
  const toNumber = (ip) => ip.split(".").reduce((sum, part) => sum * 256 + Number(part), 0);
  const toAddress = (number) => [24, 16, 8, 0].map((shift) => Math.floor(number / 2 ** shift) % 256).join(".");
  const size = 2 ** 32 - toNumber(netmask);
  const first = Math.floor(toNumber(address) / size) * size;
  return {
    address,
    network: `${toAddress(first)}/${32 - Math.log2(size)}`,
    outside: `1.0.0.0-${toAddress(first - 1)},${toAddress(first + size)}-223.255.255.255`,
  };
}

const firewallRule = (network) => `Apotek UAT: terima dari ${network}`;

function applyFirewall({ network, outside }, remove) {
  const rules = remove ? ["-Hapus"] : ["-NamaIzin", firewallRule(network), "-Jaringan", network, "-Luar", outside];
  const { status } = spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", firewallScript, ...rules], { stdio: "inherit" });
  if (status !== 0) throw new Error("Aturan firewall belum berubah. Setujui permintaan izin administrator dari Windows.");
  console.log(remove ? "Aturan firewall UAT sudah dicabut." : `Port ${API_PORT} dan ${WEB_PORT} sekarang hanya bisa dicapai dari ${network}.`);
}

function loadSettings() {
  mkdirSync(home, { recursive: true });
  const saved = existsSync(settingsFile) ? JSON.parse(readFileSync(settingsFile, "utf8")) : {};
  const secret = () => randomBytes(32).toString("hex");
  const loaded = {
    dbPassword: secret(),
    accessSecret: secret(),
    refreshSecret: secret(),
    // Diketik di ponsel, jadi pendek dan tanpa simbol. Akun terkunci setelah lima kali salah.
    password: `uat${String(randomInt(1e8)).padStart(8, "0")}`,
    pgBin: "C:/Program Files/PostgreSQL/17/bin",
    ...saved,
    ...(process.env.PG_BIN_DIR && { pgBin: process.env.PG_BIN_DIR }),
  };
  if (!existsSync(join(loaded.pgBin, "initdb.exe"))) {
    throw new Error(`PostgreSQL 17 tidak ditemukan di ${loaded.pgBin}. Isi PG_BIN_DIR dengan letak folder bin-nya.`);
  }
  if (process.argv.includes("reset")) loaded.seeded = false;
  saveSettings(loaded);
  return loaded;
}
const saveSettings = (values) => writeFileSync(settingsFile, JSON.stringify(values, null, 2));

function startDatabase({ pgBin, dbPassword }) {
  if (!existsSync(join(data, "PG_VERSION"))) {
    const passwordFile = join(home, "initdb.txt");
    writeFileSync(passwordFile, dbPassword);
    const locale = ["--encoding=UTF8", "--locale-provider=builtin", "--builtin-locale=C.UTF-8"];
    run(join(pgBin, "initdb"), ["-D", data, "-U", "postgres", "-A", "scram-sha-256", "--pwfile", passwordFile, ...locale], { stdio: ["ignore", "ignore", "inherit"] });
    rmSync(passwordFile);
  }
  // Masih menyala bila jendela sebelumnya ditutup paksa.
  if (spawnSync(join(pgBin, "pg_isready"), ["-h", "127.0.0.1", "-p", String(DB_PORT)], { stdio: "ignore" }).status === 0) return;
  const log = join(home, "postgres.log");
  try {
    run(join(pgBin, "pg_ctl"), ["-D", data, "-l", log, "-o", `-p ${DB_PORT} -c listen_addresses=127.0.0.1`, "-w", "start"], { stdio: "ignore" });
  } catch (cause) {
    throw new Error(`PostgreSQL tidak mau menyala. Sebabnya ada di ${log}.`, { cause });
  }
}

const { address, network, outside } = await findLan();
if (process.argv.includes("firewall")) {
  applyFirewall({ network, outside }, process.argv.includes("hapus"));
  process.exit();
}

// Bukan fetch: di Windows, process.exit() sesaat setelah fetch membuat Node mencetak "Assertion failed".
const health = () =>
  new Promise((resolve) => {
    get(`http://${address}:${API_PORT}/health/ready`, { agent: false }, (response) => {
      response.resume();
      resolve(response.statusCode);
    }).on("error", () => resolve(0));
  });
if ((await health()) === 200) throw new Error(`Server UAT sudah menyala di jendela lain, di ${address}.`);

settings = loadSettings();
const url = (role) => `postgresql://${DATABASE}_${role}:${settings.dbPassword}@127.0.0.1:${DB_PORT}/${DATABASE}`;
const env = {
  ...process.env,
  NODE_ENV: "development",
  LOG_LEVEL: "warn",
  HOST: address,
  PORT: String(API_PORT),
  APP_ORIGIN: `http://${address}:${WEB_PORT},http://tauri.localhost`,
  ALLOWED_CLIENTS: network,
  ADMIN_DATABASE_URL: `postgresql://postgres:${settings.dbPassword}@127.0.0.1:${DB_PORT}/postgres`,
  MIGRATION_DATABASE_URL: url("owner"),
  DATABASE_URL: url("app"),
  BACKUP_DATABASE_URL: url("backup"),
  ACCESS_TOKEN_SECRET: settings.accessSecret,
  REFRESH_TOKEN_SECRET: settings.refreshSecret,
  EXPORT_DIR: join(home, "exports"),
  BACKUP_DIR: join(home, "backups"),
  PG_BIN_DIR: settings.pgBin,
  SEED_PASSWORD: settings.password,
};
const node = (script, ...args) => [process.execPath, ["--import", "tsx", script, ...args]];
const quiet = { cwd: server, env, stdio: ["ignore", "ignore", "inherit"] };

console.log("Menyalakan PostgreSQL...");
startDatabase(settings);
if (!settings.seeded) {
  console.log("Mengisi data contoh...");
  const connection = ["-h", "127.0.0.1", "-p", String(DB_PORT), "-U", "postgres"];
  run(join(settings.pgBin, "dropdb"), [...connection, "--if-exists", "--force", DATABASE], { env: { ...env, PGPASSWORD: settings.dbPassword }, stdio: ["ignore", "ignore", "ignore"] });
  run(...node("src/scripts/db-provision.ts"), quiet);
}
run(...node("src/scripts/migrate.ts"), quiet);
if (!settings.seeded) {
  run(...node("src/db/seed.ts"), quiet);
  saveSettings({ ...settings, seeded: true });
}
if (!existsSync(backupKey)) run(...node("src/scripts/backup-keygen.ts", "--out", backupKey), quiet);
env.BACKUP_ENCRYPTION_RECIPIENT = /age1[a-z0-9]+/.exec(readFileSync(backupKey, "utf8"))[0];

console.log("Membangun web dan menyalakan server...");
Object.assign(process.env, { VITE_DATA_DRIVER: "HTTP", VITE_API_BASE_URL: "" });
await build({ mode: "uat", logLevel: "warn", build: { outDir: web, emptyOutDir: true } });
const site = await preview({
  mode: "uat",
  logLevel: "warn",
  build: { outDir: web },
  preview: { host: address, port: WEB_PORT, strictPort: true },
  plugins: [
    {
      name: "unduh-apk",
      configurePreviewServer: ({ middlewares }) =>
        void middlewares.use("/apk", (_request, response) => {
          if (!existsSync(apk)) return response.writeHead(404, { "Content-Type": "text/plain" }).end(`APK belum ada di ${apk}`);
          response.writeHead(200, {
            "Content-Type": "application/vnd.android.package-archive",
            "Content-Disposition": 'attachment; filename="mandala-medika-uat.apk"',
            "Content-Length": statSync(apk).size,
          });
          createReadStream(apk).pipe(response);
        }),
    },
  ],
});
const allowed = new BlockList();
allowed.addSubnet(network.split("/")[0], Number(network.split("/")[1]));
site.httpServer.on("connection", (socket) => allowed.check(socket.remoteAddress ?? "") || socket.destroy());

api = spawn(...node("src/server.ts"), { cwd: server, env, stdio: "inherit" });
api.on("exit", (code) => stop(code ?? 1));
for (let status; (status = await health()) !== 200; await sleep(300)) {
  if (status !== 503) continue;
  throw new Error("Data uji ini pernah dibuka dari versi aplikasi yang lebih baru. Jalankan npm run uat -- reset untuk mengulang datanya.");
}

const hasFirewall = spawnSync("netsh", ["advfirewall", "firewall", "show", "rule", `name=${firewallRule(network)}`], { stdio: "ignore" }).status === 0;
console.log(`
Server UAT menyala. Alamat laptop: ${address}

  Ponsel     unduh http://${address}:${WEB_PORT}/apk${existsSync(apk) ? "" : " (APK belum ada)"}, lalu isi ${address} di aplikasi
  Desktop    http://${address}:${WEB_PORT}
  Akun       admin.demo, apoteker.demo, kasir.demo, dokter.demo
  Sandi      ${settings.password} (sama untuk semua akun)
  Firewall   ${hasFirewall ? `hanya menerima ${network}` : "belum dipasang untuk jaringan ini. Jalankan: npm run uat -- firewall"}

Biarkan jendela ini terbuka selama uji coba. Tekan Ctrl+C untuk mematikan.
`);
