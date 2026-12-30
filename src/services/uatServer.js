import { ERROR_CODES, UAT_SERVER_KEY, apiUrlAt, fail, ok } from "./config";

/** Alamat IPv4 jaringan lokal dari isian pengguna, atau null. Di ponsel, localhost berarti ponsel itu sendiri. */
export function lanHost(text) {
  try {
    // Papan angka di sebagian ponsel hanya punya koma.
    const { hostname } = new URL(`http://${text.trim().replace(/^https?:\/\//i, "").replaceAll(",", ".")}`);
    return /^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\.[\d.]+$/.test(hostname) ? hostname : null;
  } catch {
    return null;
  }
}

/** Alamat baru disimpan setelah servernya menjawab. Berlaku mulai aplikasi dimuat ulang. */
export async function connectUatServer(text) {
  const host = lanHost(text);
  if (!host) return fail("VALIDATION_ERROR", "Isi alamat Wi-Fi laptop, misalnya 192.168.1.10.");
  try {
    const response = await fetch(new URL("/health/ready", apiUrlAt(host)), { cache: "no-store", signal: AbortSignal.timeout(8_000) });
    if (!response.ok) return fail("SERVICE_UNAVAILABLE", "Server UAT menjawab tetapi belum siap. Coba lagi sebentar lagi.");
  } catch {
    return fail(
      ERROR_CODES.NETWORK_ERROR,
      "Laptop tidak menjawab. Pastikan server UAT menyala, ponsel memakai Wi-Fi yang sama, dan izin “Perangkat di sekitar” untuk aplikasi ini sudah diberikan."
    );
  }
  localStorage.setItem(UAT_SERVER_KEY, host);
  return ok(host);
}
