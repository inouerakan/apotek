import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { z } from "zod";

/** Hanya berkas dan folder buatan aplikasi ini; isi Drive lainnya tidak terlihat. */
const SCOPE = "https://www.googleapis.com/auth/drive.file";

/** Berkas client OAuth jenis "Desktop app" dari Google Cloud Console. */
const clientSchema = z.object({
  installed: z.object({ client_id: z.string(), client_secret: z.string(), auth_uri: z.url(), token_uri: z.url() }),
});
const tokenSchema = z.object({ refresh_token: z.string() });

/**
 * Login Google lewat browser (alur aplikasi desktop dengan PKCE) dan menukarnya dengan refresh token.
 * Jawaban Google diterima di alamat lokal komputer ini, jadi kodenya tidak pernah melewati server lain.
 */
export async function signInToDrive(clientJson: string, openUrl: (url: string) => void) {
  const { client_id, client_secret, auth_uri, token_uri } = clientSchema.parse(JSON.parse(clientJson)).installed;
  const verifier = randomBytes(48).toString("base64url");
  const state = randomBytes(24).toString("base64url");
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const redirect_uri = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    const answer = new Promise<string>((resolve, reject) => {
      server.on("request", (request, response) => {
        const { searchParams } = new URL(request.url!, redirect_uri);
        if (searchParams.get("state") !== state) {
          response.writeHead(404).end();
          return;
        }
        const code = searchParams.get("code");
        response.writeHead(200, { "content-type": "text/plain; charset=utf-8", connection: "close" });
        response.end(code ? "Berhasil. Tutup halaman ini dan kembali ke terminal." : "Izin tidak diberikan.");
        if (code) resolve(code);
        else reject(new Error("Izin Google Drive tidak diberikan."));
      });
    });
    const url = new URL(auth_uri);
    url.search = new URLSearchParams({
      client_id,
      redirect_uri,
      response_type: "code",
      scope: SCOPE,
      state,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
      access_type: "offline",
      prompt: "consent",
    }).toString();
    openUrl(url.toString());

    const reply = await fetch(token_uri, {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id,
        client_secret,
        redirect_uri,
        code: await answer,
        code_verifier: verifier,
      }),
    });
    if (!reply.ok) throw new Error(`Google menolak login (${reply.status}).`);
    const { refresh_token } = tokenSchema.parse(await reply.json());
    return { type: "authorized_user" as const, client_id, client_secret, refresh_token, token_uri };
  } finally {
    server.close();
  }
}
