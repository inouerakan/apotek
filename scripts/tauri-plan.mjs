import { loadEnv } from "vite";

/**
 * Argumen untuk Tauri CLI, ditambah konfigurasi bila build UAT. Build production tidak pernah mendapat kelonggaran UAT:
 * CSP-nya hanya mengizinkan alamat API dari VITE_API_BASE_URL.
 *
 * APOTEK_UAT=1 membuat APK debug Android atau installer Windows untuk UAT (docs/UAT-ANDROID.md). Alamat servernya diisi
 * di aplikasi, jadi CSP-nya mengizinkan HTTP ke port 8080 di jaringan lokal.
 */
export function planBuild(args, env, config, cwd) {
  if (!args.includes("build") || args.includes("--help")) return args;
  const isUat = env.APOTEK_UAT === "1";
  const isAndroid = args.includes("android");
  // Android hanya boleh varian debug, karena varian itu yang memakai HTTP dan terpasang berdampingan dengan aplikasi resmi.
  if (isUat && isAndroid && !args.includes("--debug")) {
    throw new Error("APOTEK_UAT=1 untuk Android hanya di `android build --debug`.");
  }
  const api = isUat ? "http://*:8080" : URL.parse(loadEnv("production", cwd, "VITE_").VITE_API_BASE_URL ?? "")?.origin;
  if (!api) throw new Error("VITE_API_BASE_URL wajib diisi, misalnya https://api.example.com/api/v1.");
  // Build tidak pernah memakai dev server. devUrl (localhost:1420) dan perintah dev dibuang agar tidak ikut ke APK atau biner.
  const override = {
    app: { security: { csp: { "connect-src": `${config.app.security.csp["connect-src"]} ${api}` } } },
    build: { devUrl: null, beforeDevCommand: null },
  };
  if (isUat) {
    override.build.beforeBuildCommand = `${config.build.beforeBuildCommand} -- --mode uat`;
    if (isAndroid) {
      // Terpasang berdampingan dengan aplikasi resmi, bukan menggantikannya.
      override.bundle = { android: { debugApplicationIdSuffix: ".uat" } };
    } else {
      // Nama, folder, dan penyimpanan lokal sendiri, supaya tidak tercampur dengan aplikasi resmi di komputer yang sama.
      Object.assign(override, { identifier: `${config.identifier}.uat`, productName: "Mandala Medika UAT" });
      override.app.windows = [{ ...config.app.windows[0], title: "Mandala Medika UAT" }];
    }
  }
  return [...args, "--config", JSON.stringify(override)];
}
