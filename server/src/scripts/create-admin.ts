/**
 * Membuat admin pertama. Interaktif:  npm run admin:create
 * Tanpa interaksi (provisioning):     npm run admin:create -- --username admin --name "Nama" --temporary
 *   → mencetak kata sandi sementara sekali; wajib diganti saat masuk pertama.
 */
import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { eq } from "drizzle-orm";
import { createDatabase, inTransaction } from "../db/client.js";
import { auditLogs, roles, userRoles, users } from "../db/schema/index.js";
import { hashPassword, newPassword, temporaryPassword } from "../modules/auth/passwords.js";
import { findUserByUsername } from "../modules/auth/auth.repository.js";

const { values } = parseArgs({
  options: { username: { type: "string" }, name: { type: "string" }, temporary: { type: "boolean", default: false } },
});

/** Membaca kata sandi tanpa menampilkannya. */
async function readHidden(prompt: string): Promise<string> {
  if (!stdin.isTTY) throw new Error("Terminal tidak interaktif. Pakai --temporary.");
  stdout.write(prompt);
  stdin.setRawMode(true);
  stdin.resume();
  let text = "";
  for await (const chunk of stdin) {
    for (const character of (chunk as Buffer).toString("utf8")) {
      if (character === "\r" || character === "\n") {
        stdin.setRawMode(false);
        stdin.pause();
        stdout.write("\n");
        return text;
      }
      if (character === "\u0003") process.exit(130);
      text = character === "\u007f" || character === "\b" ? text.slice(0, -1) : text + character;
    }
  }
  return text;
}

async function ask(prompt: string): Promise<string> {
  const reader = createInterface({ input: stdin, output: stdout });
  try {
    return (await reader.question(prompt)).trim();
  } finally {
    reader.close();
  }
}

async function choosePassword(): Promise<string> {
  for (;;) {
    const password = await readHidden("Kata sandi (min. 10 karakter): ");
    const checked = newPassword.safeParse(password);
    if (!checked.success) console.error(checked.error.issues[0]?.message);
    else if ((await readHidden("Ulangi kata sandi: ")) !== password) console.error("Kata sandi tidak sama.");
    else return password;
  }
}

if (!process.env["DATABASE_URL"]) {
  console.error("DATABASE_URL belum diisi.");
  process.exit(1);
}
const { db, close } = createDatabase(process.env["DATABASE_URL"], { max: 1 });
try {
  const username = values.username ?? (await ask("Username: "));
  if (!/^[a-z0-9][a-z0-9._-]{2,39}$/i.test(username)) throw new Error("Username minimal 3 karakter tanpa spasi.");
  if (await findUserByUsername(db, username)) throw new Error(`Username ${username} sudah ada.`);
  const displayName = values.name ?? (await ask("Nama lengkap: "));
  if (!displayName) throw new Error("Nama wajib diisi.");

  const password = values.temporary ? temporaryPassword() : await choosePassword();
  const passwordHash = await hashPassword(password);
  await inTransaction(db, async (tx) => {
    const [admin] = await tx.select().from(roles).where(eq(roles.code, "ADMIN"));
    if (!admin) throw new Error("Role belum ada. Jalankan npm run db:migrate terlebih dahulu.");
    const [user] = await tx
      .insert(users)
      .values({ username, displayName, passwordHash, mustChangePassword: values.temporary })
      .returning({ id: users.id });
    await tx.insert(userRoles).values({ userId: user!.id, roleId: admin.id });
    await tx.insert(auditLogs).values({
      action: "user.create",
      entityType: "user",
      entityId: user!.id,
      afterJson: { username, roles: ["ADMIN"], via: "cli" },
    });
  });
  console.log(`Admin ${username} dibuat.`);
  if (values.temporary) console.log(`Kata sandi sementara (tampil sekali, wajib diganti): ${password}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await close();
}
