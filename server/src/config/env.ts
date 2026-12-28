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
  BACKUP_ENCRYPTION_RECIPIENT: optionalText,
  PG_BIN_DIR: optionalText,
  GOOGLE_DRIVE_ENABLED: boolean.default(false),
  GOOGLE_DRIVE_FOLDER_ID: optionalText,
  GOOGLE_APPLICATION_CREDENTIALS: optionalText,
});

export type AppConfig = z.output<typeof schema>;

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
  if (config.NODE_ENV === "production") {
    const problems = productionProblems(config);
    if (problems.length > 0) {
      throw new Error(`Konfigurasi production tidak aman:\n${problems.map((p) => `- ${p}`).join("\n")}`);
    }
  }
  return config;
}
