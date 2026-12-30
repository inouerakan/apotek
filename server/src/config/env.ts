import { z } from "zod";

const boolean = z.enum(["true", "false"]).transform((value) => value === "true");

/** "15m" → 900 detik. */
const duration = z
  .string()
  .regex(/^\d+[smhd]$/, "Gunakan format seperti 15m atau 30d")
  .transform((value) => {
    const unit = { s: 1, m: 60, h: 3600, d: 86400 }[value.at(-1) as "s" | "m" | "h" | "d"];
    return Number(value.slice(0, -1)) * unit;
  });

const optionalText = z
  .string()
  .trim()
  .optional()
  .transform((value) => value || undefined);

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(0).max(65535).default(8080),
  HOST: z.string().default("127.0.0.1"),
  API_PREFIX: z.string().startsWith("/").default("/api/v1"),
  /** Daftar origin yang boleh memanggil API, dipisah koma. */
  APP_ORIGIN: z
    .string()
    .default("http://localhost:1420,http://127.0.0.1:1420")
    .transform((value) => value.split(",").map((origin) => origin.trim()).filter(Boolean)),
  /** Alamat reverse proxy tepercaya (mis. "loopback" atau CIDR), dipisah koma. Kosong = koneksi langsung. */
  TRUSTED_PROXIES: optionalText,
  /**
   * Jaringan (CIDR IPv4) yang boleh menyambung, dipisah koma. Kosong = semua. Untuk API yang dibuka langsung di Wi-Fi;
   * di belakang reverse proxy semua sambungan datang dari alamat proxy itu.
   */
  ALLOWED_CLIENTS: z
    .string()
    .default("")
    .transform((value) => value.split(",").map((network) => network.trim()).filter(Boolean))
    .pipe(z.array(z.cidrv4("Gunakan CIDR seperti 192.168.1.0/24"))),
  /** Per alamat IP. Semua perangkat di satu apotek biasanya keluar lewat satu alamat yang sama. */
  RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(60).default(600),

  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  MIGRATION_DATABASE_URL: optionalText,
  BACKUP_DATABASE_URL: optionalText,
  DB_POOL_MAX: z.coerce.number().int().min(1).max(50).default(8),

  ACCESS_TOKEN_SECRET: z.string().min(32),
  REFRESH_TOKEN_SECRET: z.string().min(32),
  ACCESS_TOKEN_TTL: duration.default(900),
  REFRESH_TOKEN_TTL: duration.default(30 * 86400),
  LOGIN_MAX_ATTEMPTS: z.coerce.number().int().min(1).default(5),

  TIMEZONE: z.literal("Asia/Jakarta").default("Asia/Jakarta"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),

  EXPORT_DIR: z.string().default("var/exports"),
  EXPORT_TTL_HOURS: z.coerce.number().int().min(1).max(168).default(24),

  SCHEDULER_ENABLED: boolean.default(false),
  BACKUP_DIR: z.string().default("var/backups"),
  /** Public key age, dipisah koma. Setiap private key pasangannya bisa membuka backup sendiri-sendiri. */
  BACKUP_ENCRYPTION_RECIPIENT: z
    .string()
    .default("")
    .transform((value) => value.split(",").map((key) => key.trim()).filter(Boolean)),
  PG_BIN_DIR: optionalText,
  GOOGLE_DRIVE_ENABLED: boolean.default(false),
  GOOGLE_DRIVE_FOLDER_ID: optionalText,
  GOOGLE_APPLICATION_CREDENTIALS: optionalText,
});

export type AppConfig = z.output<typeof schema>;

/** Backup yang dijadwalkan tetapi pasti gagal lebih berbahaya daripada server yang menolak menyala. */
function backupProblems(config: AppConfig): string[] {
  const problems: string[] = [];
  if (config.SCHEDULER_ENABLED) {
    if (!config.BACKUP_DATABASE_URL) problems.push("BACKUP_DATABASE_URL: wajib bila SCHEDULER_ENABLED=true");
    if (config.BACKUP_ENCRYPTION_RECIPIENT.length === 0) {
      problems.push("BACKUP_ENCRYPTION_RECIPIENT: wajib bila SCHEDULER_ENABLED=true");
    }
  }
  if (config.BACKUP_ENCRYPTION_RECIPIENT.some((key) => !/^age1[a-z0-9]{50,}$/.test(key))) {
    problems.push("BACKUP_ENCRYPTION_RECIPIENT: harus public key age (diawali age1), bukan private key");
  }
  if (config.GOOGLE_DRIVE_ENABLED && !(config.GOOGLE_DRIVE_FOLDER_ID && config.GOOGLE_APPLICATION_CREDENTIALS)) {
    problems.push("GOOGLE_DRIVE_ENABLED: isi juga GOOGLE_DRIVE_FOLDER_ID dan GOOGLE_APPLICATION_CREDENTIALS");
  }
  return problems;
}

const PLACEHOLDER = /change-me|replace-with|configure-outside/i;
const NATIVE_ORIGINS = new Set(["http://tauri.localhost", "https://tauri.localhost", "tauri://localhost"]);

function productionProblems(config: AppConfig): string[] {
  const problems: string[] = [];
  for (const key of ["DATABASE_URL", "ACCESS_TOKEN_SECRET", "REFRESH_TOKEN_SECRET"] as const) {
    if (PLACEHOLDER.test(config[key])) problems.push(`${key}: masih memakai nilai contoh`);
  }
  if (config.ACCESS_TOKEN_SECRET === config.REFRESH_TOKEN_SECRET) {
    problems.push("REFRESH_TOKEN_SECRET: harus berbeda dari ACCESS_TOKEN_SECRET");
  }
  for (const origin of config.APP_ORIGIN) {
    if (!origin.startsWith("https://") && !NATIVE_ORIGINS.has(origin)) {
      problems.push(`APP_ORIGIN: ${origin} bukan HTTPS`);
    }
  }
  return problems;
}

export function loadConfig(source: NodeJS.ProcessEnv = process.env): AppConfig {
  // Variabel yang ditulis kosong di .env diperlakukan sama dengan tidak diisi.
  const filled = Object.fromEntries(Object.entries(source).filter(([, value]) => value !== ""));
  const parsed = schema.safeParse(filled);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((issue) => `- ${issue.path.join(".")}: ${issue.message}`);
    throw new Error(`Konfigurasi environment tidak valid:\n${lines.join("\n")}`);
  }
  const config = parsed.data;
  if (config.APP_ORIGIN.includes("*")) throw new Error("APP_ORIGIN tidak boleh memakai wildcard.");
  const problems = [...backupProblems(config), ...(config.NODE_ENV === "production" ? productionProblems(config) : [])];
  if (problems.length > 0) throw new Error(`Konfigurasi ditolak:\n${problems.map((p) => `- ${p}`).join("\n")}`);
  return config;
}
