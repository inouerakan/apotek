import { openAsBlob } from "node:fs";
import { readFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { importPKCS8, SignJWT } from "jose";
import { z } from "zod";
import { ChecksumMismatch, type BackupObject, type BackupStorage } from "./storage.js";

/**
 * Hanya untuk service account, yang wajib memakai Shared Drive karena tidak punya kuota sendiri. Akun itu khusus
 * backup dan hanya melihat drive yang dibagikan kepadanya; `drive.file` tidak cukup karena foldernya buatan orang
 * lain. Akun Google biasa memakai scope yang disetujui saat `backup:drive-login`.
 */
const SCOPE = "https://www.googleapis.com/auth/drive";
const ATTEMPTS = 4;

const credentialsSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("service_account"),
    client_email: z.string(),
    private_key: z.string(),
    token_uri: z.url().default("https://oauth2.googleapis.com/token"),
  }),
  z.object({
    type: z.literal("authorized_user"),
    client_id: z.string(),
    client_secret: z.string(),
    refresh_token: z.string(),
    token_uri: z.url().default("https://oauth2.googleapis.com/token"),
  }),
]);
type Credentials = z.output<typeof credentialsSchema>;

interface DriveFile {
  id: string;
  size?: string;
  sha256Checksum?: string;
}

class DriveError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

const isTemporary = (error: unknown) =>
  !(error instanceof DriveError) || error.status === 429 || error.status >= 500 || error.status === 401;

export class GoogleDriveStorage implements BackupStorage {
  readonly #credentialsPath: string;
  readonly #folderId: string;
  readonly #api: string;
  readonly #retryDelayMs: number;
  #token: { value: string; expiresAt: number } | undefined;

  constructor(options: { credentialsPath: string; folderId: string; apiUrl?: string; retryDelayMs?: number }) {
    this.#credentialsPath = options.credentialsPath;
    this.#folderId = options.folderId;
    this.#api = options.apiUrl ?? "https://www.googleapis.com";
    this.#retryDelayMs = options.retryDelayMs ?? 2_000;
  }

  async reserveId() {
    const reply = await this.#retry(() => this.#request("GET", "/drive/v3/files/generateIds?count=1&space=drive"));
    const { ids } = (await reply.json()) as { ids: string[] };
    return ids[0]!;
  }

  async store(object: BackupObject, id: string) {
    await this.#retry(async () => {
      // Percobaan sebelumnya mungkin sudah berhasil walau jawabannya tidak sampai.
      const existing = await this.#find(id);
      if (!existing) await this.#upload(object, id);
      const stored = existing ?? (await this.#find(id));
      if (stored?.sha256Checksum !== object.sha256 || Number(stored.size) !== object.sizeBytes) {
        throw new ChecksumMismatch("Google Drive");
      }
    });
  }

  async remove(id: string) {
    await this.#retry(() => this.#request("DELETE", `/drive/v3/files/${id}?supportsAllDrives=true`, {}, [404]));
  }

  /** Folder buatan aplikasi, supaya akun OAuth cukup diberi scope `drive.file`. */
  async createFolder(name: string): Promise<string> {
    const reply = await this.#request("POST", "/drive/v3/files?supportsAllDrives=true&fields=id", {
      headers: { "content-type": "application/json; charset=UTF-8" },
      body: JSON.stringify({ name, mimeType: "application/vnd.google-apps.folder" }),
    });
    return ((await reply.json()) as DriveFile).id;
  }

  async #upload(object: BackupObject, id: string) {
    const session = await this.#request(
      "POST",
      "/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=id",
      {
        headers: {
          "content-type": "application/json; charset=UTF-8",
          "x-upload-content-type": "application/x-tar",
          "x-upload-content-length": String(object.sizeBytes),
        },
        body: JSON.stringify({ id, name: object.name, parents: [this.#folderId], mimeType: "application/x-tar" }),
      },
    );
    const location = session.headers.get("location");
    if (!location) throw new Error("Google Drive tidak memberi alamat unggahan.");
    const reply = await fetch(location, {
      method: "PUT",
      headers: { "content-type": "application/x-tar" },
      body: await openAsBlob(object.path),
      signal: AbortSignal.timeout(30 * 60_000),
    });
    await assertOk(reply);
  }

  async #find(id: string): Promise<DriveFile | null> {
    const reply = await this.#request(
      "GET",
      `/drive/v3/files/${id}?fields=id,size,sha256Checksum&supportsAllDrives=true`,
      {},
      [404],
    );
    return reply.status === 404 ? null : ((await reply.json()) as DriveFile);
  }

  async #request(method: string, path: string, init: RequestInit = {}, allowed: number[] = []) {
    const reply = await fetch(`${this.#api}${path}`, {
      ...init,
      method,
      headers: { ...(init.headers as Record<string, string>), authorization: `Bearer ${await this.#accessToken()}` },
      signal: AbortSignal.timeout(60_000),
    });
    if (reply.status === 401) this.#token = undefined;
    if (!allowed.includes(reply.status)) await assertOk(reply);
    return reply;
  }

  async #accessToken(): Promise<string> {
    if (this.#token && this.#token.expiresAt > Date.now() + 60_000) return this.#token.value;
    const credentials = credentialsSchema.parse(JSON.parse(await readFile(this.#credentialsPath, "utf8")));
    const reply = await fetch(credentials.token_uri, {
      method: "POST",
      body: new URLSearchParams(await grant(credentials)),
      signal: AbortSignal.timeout(30_000),
    });
    await assertOk(reply);
    const { access_token, expires_in } = (await reply.json()) as { access_token: string; expires_in: number };
    this.#token = { value: access_token, expiresAt: Date.now() + expires_in * 1000 };
    return access_token;
  }

  async #retry<T>(work: () => Promise<T>): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await work();
      } catch (error) {
        if (attempt >= ATTEMPTS || error instanceof ChecksumMismatch || !isTemporary(error)) throw error;
        await sleep(this.#retryDelayMs * 2 ** (attempt - 1));
      }
    }
  }
}

async function grant(credentials: Credentials): Promise<Record<string, string>> {
  if (credentials.type === "authorized_user") {
    const { client_id, client_secret, refresh_token } = credentials;
    return { grant_type: "refresh_token", client_id, client_secret, refresh_token };
  }
  const assertion = await new SignJWT({ scope: SCOPE })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(credentials.client_email)
    .setAudience(credentials.token_uri)
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(await importPKCS8(credentials.private_key, "RS256"));
  return { grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion };
}

/** Isi jawaban tidak ikut di pesan: bisa memuat rincian akun. */
async function assertOk(reply: Response) {
  if (reply.ok) return;
  await reply.body?.cancel();
  throw new DriveError(`Google Drive menjawab ${reply.status}.`, reply.status);
}
