import { bigint, index, integer, jsonb, pgEnum, pgTable, text, unique, uuid } from "drizzle-orm/pg-core";
import { createdAt, id, instant } from "../columns.js";
import { users } from "./identity.js";

export const jobStatus = pgEnum("job_status", ["PENDING", "RUNNING", "SUCCESS", "FAILED", "EXPIRED"]);
export const exportFormat = pgEnum("export_format", ["PDF", "XLSX", "CSV"]);
export const backupType = pgEnum("backup_type", ["DAILY", "WEEKLY", "QUARTERLY", "MANUAL"]);
export const offsiteStatus = pgEnum("offsite_status", ["DISABLED", "PENDING", "UPLOADED", "FAILED"]);

export const idempotencyKeys = pgTable(
  "idempotency_keys",
  {
    id: id(),
    scope: text("scope").notNull(),
    key: text("key").notNull(),
    requestHash: text("request_hash").notNull(),
    responseJson: jsonb("response_json"),
    statusCode: integer("status_code"),
    createdAt: createdAt(),
    expiresAt: instant("expires_at").notNull(),
  },
  (t) => [
    unique("idempotency_keys_scope_key_uq").on(t.scope, t.key),
    index("idempotency_keys_expires_idx").on(t.expiresAt),
  ],
);

export const exportJobs = pgTable(
  "export_jobs",
  {
    id: id(),
    requestedBy: uuid("requested_by").notNull().references(() => users.id),
    exportType: text("export_type").notNull(),
    filtersJson: jsonb("filters_json").notNull(),
    format: exportFormat("format").notNull(),
    status: jobStatus("status").notNull().default("PENDING"),
    fileKey: text("file_key"),
    fileName: text("file_name"),
    rowCount: integer("row_count"),
    sizeBytes: bigint("size_bytes", { mode: "number" }),
    checksumSha256: text("checksum_sha256"),
    expiresAt: instant("expires_at"),
    createdAt: createdAt(),
    completedAt: instant("completed_at"),
    errorMessage: text("error_message"),
  },
  (t) => [index("export_jobs_requested_idx").on(t.requestedBy, t.createdAt.desc())],
);

export const backupRuns = pgTable(
  "backup_runs",
  {
    id: id(),
    backupType: backupType("backup_type").notNull(),
    status: jobStatus("status").notNull().default("RUNNING"),
    storageTarget: text("storage_target").notNull(),
    fileKey: text("file_key"),
    checksumSha256: text("checksum_sha256"),
    sizeBytes: bigint("size_bytes", { mode: "number" }),
    /** Versi skema dan jumlah baris per tabel pada snapshot yang sama dengan dump. */
    manifestJson: jsonb("manifest_json"),
    offsiteStatus: offsiteStatus("offsite_status").notNull().default("DISABLED"),
    remoteFileId: text("remote_file_id"),
    remoteUploadedAt: instant("remote_uploaded_at"),
    startedAt: instant("started_at").notNull().defaultNow(),
    completedAt: instant("completed_at"),
    createdBy: uuid("created_by").references(() => users.id),
    errorMessage: text("error_message"),
    /** Saat berkas dihapus oleh kebijakan retensi. */
    prunedAt: instant("pruned_at"),
  },
  (t) => [index("backup_runs_started_idx").on(t.startedAt.desc())],
);

export const restoreDrills = pgTable("restore_drills", {
  id: id(),
  /** Tanpa foreign key: drill bisa memakai berkas dari server lain. */
  backupRunId: uuid("backup_run_id"),
  fileName: text("file_name").notNull(),
  status: jobStatus("status").notNull(),
  startedAt: instant("started_at").notNull(),
  completedAt: instant("completed_at"),
  durationMs: integer("duration_ms"),
  detailsJson: jsonb("details_json"),
});

export const documentPrints = pgTable(
  "document_prints",
  {
    id: id(),
    documentType: text("document_type").notNull(),
    referenceId: uuid("reference_id").notNull(),
    printedBy: uuid("printed_by").notNull().references(() => users.id),
    printedAt: instant("printed_at").notNull(),
  },
  (t) => [index("document_prints_reference_idx").on(t.documentType, t.referenceId)],
);
