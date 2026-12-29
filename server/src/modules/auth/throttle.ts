const WINDOW_MS = 15 * 60_000;
const MAX_FAILURES_PER_IP = 30;
const MAX_TRACKED_KEYS = 10_000;

/**
 * Menahan tebakan kata sandi. Yang dihitung hanya percobaan gagal, per pasangan IP + username dan per IP.
 * Akun tidak pernah dikunci global, supaya orang luar tidak bisa mengunci pengguna yang sah.
 */
export class LoginThrottle {
  private readonly failures = new Map<string, { count: number; resetAt: number }>();

  constructor(private readonly maxPerUser: number) {}

  private keys(ip: string, username: string): [string, number][] {
    return [
      [`${ip}|${username.toLowerCase()}`, this.maxPerUser],
      [ip, MAX_FAILURES_PER_IP],
    ];
  }

  /** Sisa detik pemblokiran, atau 0 bila boleh mencoba. */
  blockedFor(ip: string, username: string, now: number): number {
    let wait = 0;
    for (const [key, limit] of this.keys(ip, username)) {
      const entry = this.failures.get(key);
      if (entry && entry.resetAt > now && entry.count >= limit) wait = Math.max(wait, entry.resetAt - now);
    }
    return Math.ceil(wait / 1000);
  }

  recordFailure(ip: string, username: string, now: number) {
    if (this.failures.size > MAX_TRACKED_KEYS) {
      for (const [key, entry] of this.failures) if (entry.resetAt <= now) this.failures.delete(key);
    }
    for (const [key] of this.keys(ip, username)) {
      const entry = this.failures.get(key);
      if (entry && entry.resetAt > now) entry.count += 1;
      else this.failures.set(key, { count: 1, resetAt: now + WINDOW_MS });
    }
  }

  recordSuccess(ip: string, username: string) {
    this.failures.delete(`${ip}|${username.toLowerCase()}`);
  }
}
