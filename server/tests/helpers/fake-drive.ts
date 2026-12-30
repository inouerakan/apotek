import { createHash, generateKeyPairSync, randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { buffer } from "node:stream/consumers";
import { jwtVerify } from "jose";

interface StoredFile {
  id: string;
  name: string;
  parents: string[];
  content: Buffer;
}

const USER: Record<string, string> = { client_id: "uji", client_secret: "uji", refresh_token: "uji" };

/** Tiruan bagian Google Drive API yang dipakai aplikasi, termasuk gangguan jaringannya. */
export async function startFakeDrive(folder: string) {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const files = new Map<string, StoredFile>();
  const sessions = new Map<string, { id: string; name: string; parents: string[] }>();
  /** Gangguan untuk unggahan berikutnya, berurutan. */
  const faults: ("unavailable" | "lost-reply" | "corrupt")[] = [];
  const state = { isDown: false, uploads: 0, challenge: "", scope: "" };
  const token = randomBytes(12).toString("hex");

  async function handle(request: IncomingMessage, response: ServerResponse) {
    const url = new URL(request.url!, "http://drive");
    const json = (status: number, body: unknown, headers = {}) =>
      response.writeHead(status, { "content-type": "application/json", ...headers }).end(JSON.stringify(body));
    if (state.isDown) return json(503, {});

    if (url.pathname === "/auth") {
      state.challenge = url.searchParams.get("code_challenge")!;
      state.scope = url.searchParams.get("scope")!;
      const target = new URL(url.searchParams.get("redirect_uri")!);
      target.search = new URLSearchParams({ code: "kode-uji", state: url.searchParams.get("state")! }).toString();
      return response.writeHead(302, { location: target.toString() }).end();
    }
    if (url.pathname === "/token") {
      const form = new URLSearchParams((await buffer(request)).toString());
      if (form.get("grant_type") === "authorization_code") {
        const challenge = createHash("sha256").update(form.get("code_verifier")!).digest("base64url");
        const isValid = form.get("code") === "kode-uji" && challenge === state.challenge;
        return isValid ? json(200, { refresh_token: USER["refresh_token"] }) : json(400, {});
      }
      if (form.get("grant_type") === "refresh_token") {
        const isKnown = ["client_id", "client_secret", "refresh_token"].every((key) => form.get(key) === USER[key]);
        return isKnown ? json(200, { access_token: token, expires_in: 3600 }) : json(400, {});
      }
      await jwtVerify(form.get("assertion")!, publicKey, { issuer: "backup@uji.invalid", audience: `${base()}/token` });
      return json(200, { access_token: token, expires_in: 3600 });
    }
    if (request.method === "PUT" && url.pathname.startsWith("/session/")) {
      const session = sessions.get(url.pathname)!;
      const content = await buffer(request);
      state.uploads += 1;
      const fault = faults.shift();
      if (fault === "unavailable") return json(503, {});
      files.set(session.id, { ...session, content: fault === "corrupt" ? content.subarray(1) : content });
      if (fault === "lost-reply") return request.socket.destroy();
      return json(200, { id: session.id });
    }
    if (request.headers.authorization !== `Bearer ${token}`) return json(401, {});
    if (url.pathname === "/drive/v3/files" && request.method === "POST") return json(200, { id: "folder-uji" });
    if (url.pathname === "/drive/v3/files/generateIds") return json(200, { ids: [randomBytes(8).toString("hex")] });
    if (url.pathname === "/upload/drive/v3/files") {
      const metadata = JSON.parse((await buffer(request)).toString());
      if (files.has(metadata.id)) return json(409, {});
      const path = `/session/${randomBytes(6).toString("hex")}`;
      sessions.set(path, metadata);
      return json(200, {}, { location: `${base()}${path}` });
    }
    const file = files.get(url.pathname.split("/").pop()!);
    if (!file) return json(404, {});
    if (request.method === "DELETE") {
      files.delete(file.id);
      return response.writeHead(204).end();
    }
    const sha256Checksum = createHash("sha256").update(file.content).digest("hex");
    return json(200, { id: file.id, size: String(file.content.length), sha256Checksum });
  }

  const server = createServer((request, response) => {
    handle(request, response).catch(() => response.destroy());
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = () => `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  const credentialsPath = join(folder, "service-account.json");
  writeFileSync(
    credentialsPath,
    JSON.stringify({
      type: "service_account",
      client_email: "backup@uji.invalid",
      private_key: privateKey.export({ type: "pkcs8", format: "pem" }),
      token_uri: `${base()}/token`,
    }),
  );
  return {
    files,
    faults,
    state,
    options: { credentialsPath, folderId: "folder-uji", apiUrl: base(), retryDelayMs: 1 },
    clientJson: JSON.stringify({ installed: { ...USER, auth_uri: `${base()}/auth`, token_uri: `${base()}/token` } }),
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
