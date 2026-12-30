import { z } from "zod";
import type { Access, RouteInfo } from "./route.js";

type JsonSchema = {
  type?: string;
  format?: string;
  enum?: unknown[];
  const?: unknown;
  anyOf?: JsonSchema[];
  oneOf?: JsonSchema[];
  properties?: Record<string, JsonSchema>;
  required?: string[];
  items?: JsonSchema;
  default?: unknown;
};

/** Skema permintaan sebagai notasi ringkas bergaya TypeScript. */
function typeText(schema: JsonSchema, indent = ""): string {
  if (schema.const !== undefined) return JSON.stringify(schema.const);
  if (schema.enum) return schema.enum.map((value) => JSON.stringify(value)).join(" | ");
  const variants = schema.anyOf ?? schema.oneOf;
  if (variants) return [...new Set(variants.map((variant) => typeText(variant, indent)))].join(" | ");
  if (schema.type === "array") return `[${typeText(schema.items ?? {}, indent)}]`;
  if (schema.type === "object") {
    const inner = `${indent}  `;
    const fields = Object.entries(schema.properties ?? {}).map(([name, field]) => {
      const isOptional = !schema.required?.includes(name);
      const fallback =
        field.default === undefined || typeof field.default === "object" ? "" : `  // bawaan ${JSON.stringify(field.default)}`;
      return `${inner}${name}${isOptional ? "?" : ""}: ${typeText(field, inner)}${fallback}`;
    });
    return fields.length > 0 ? `{\n${fields.join("\n")}\n${indent}}` : "{}";
  }
  return schema.format === "uuid" ? "uuid" : (schema.type ?? "unknown");
}

const describeSchema = (schema: z.ZodType) =>
  typeText(z.toJSONSchema(schema, { io: "input", unrepresentable: "any" }) as JsonSchema);

const accessText = (access: Access) => {
  if (access === "public") return "publik";
  if (access === "authenticated") return "cukup login";
  return typeof access === "string" ? `\`${access}\`` : access.anyOf.map((code) => `\`${code}\``).join(" atau ");
};

const hasFields = (text: string) => text !== "{}";

/** Isi docs/API.md. Tes memastikan berkas itu selalu sama dengan tabel rute. */
export function renderApiDocs(routes: readonly RouteInfo[]): string {
  const lines = [
    "# Referensi API",
    "",
    "Dibuat otomatis dari kode dengan `npm run docs:api` di folder `server`. Jangan diubah manual.",
    "",
    "Bentuk respons, kode error, dan aturan umum ada di [DATA_CONTRACT.md](DATA_CONTRACT.md).",
    "",
    `Jumlah endpoint: ${routes.length}, ditambah \`GET /health/live\` dan \`GET /health/ready\` tanpa awalan untuk pemantauan.`,
  ];
  for (const [tag, group] of Map.groupBy(routes, (route) => route.tag)) {
    lines.push("", `## ${tag}`, "", "| Endpoint | Izin | Keterangan |", "| --- | --- | --- |");
    for (const route of group) {
      const note = route.idempotent ? `${route.summary}. Wajib \`Idempotency-Key\`` : route.summary;
      lines.push(`| \`${route.method} ${route.url}\` | ${accessText(route.access)} | ${note} |`);
    }
    for (const route of group) {
      const parts = [
        ["Query", route.query],
        ["Body", route.body],
      ] as const;
      for (const [name, schema] of parts) {
        const text = schema ? describeSchema(schema) : "{}";
        if (hasFields(text)) lines.push("", `${name} \`${route.method} ${route.url}\``, "", "```ts", text, "```");
      }
    }
  }
  return `${lines.join("\n")}\n`;
}
