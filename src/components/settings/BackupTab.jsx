import React, { useCallback, useEffect, useRef, useState } from "react";
import { ClipboardCheck, DatabaseBackup, FileDown, TriangleAlert } from "lucide-react";
import { useCan, useQuery } from "../../hooks/useApp";
import { downloadBackup, getSystemStatus, listBackups, listRestoreDrills, recordRestoreDrill, startBackup } from "../../services";
import { formatTimestampWIB } from "../../utils/dates";
import { saveFile } from "../../utils/files";
import { formatBytes, formatNumber } from "../../utils/format";
import { notify, notifyResult } from "../../utils/notify";
import { DataList, EmptyState, Facts, Notice, QueryView, Section } from "../common";
import { Button, Card, Drawer, StatusBadge } from "../ui";

const POLL_MS = 3000;
const TYPES = { DAILY: "Harian", WEEKLY: "Mingguan", QUARTERLY: "Triwulan", MANUAL: "Manual" };
const STATUS = {
  RUNNING: { label: "Berjalan", tone: "warning" },
  SUCCESS: { label: "Berhasil", tone: "success" },
  FAILED: { label: "Gagal", tone: "danger" },
};
const OFFSITE = { DISABLED: "Tidak aktif", PENDING: "Menunggu unggah", UPLOADED: "Terunggah", FAILED: "Gagal, dicoba lagi" };

const Badge = ({ status }) => <StatusBadge tone={STATUS[status].tone}>{STATUS[status].label}</StatusBadge>;
const Mono = ({ children }) => <span className="font-mono text-[12.5px] tabular-nums">{children}</span>;

export function BackupTab() {
  const status = useQuery(getSystemStatus);
  return (
    <div className="space-y-8">
      <QueryView query={status}>{(data) => <SystemStatus status={data} />}</QueryView>
      <Backups onFinished={status.reload} />
      <RestoreDrills onRecorded={status.reload} />
    </div>
  );
}

function SystemStatus({ status }) {
  const { alerts, database, disk, memory, cpu, backup } = status;
  const mismatches = Object.values(database.violations).reduce((sum, count) => sum + count, 0);
  return (
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_380px] gap-5 items-start">
      <div className="space-y-2.5">
        {alerts.length === 0 && <Notice tone="success">Server, database, dan backup dalam keadaan baik.</Notice>}
        {alerts.map(({ code, level, message }) => (
          <Notice key={code} tone={level === "critical" ? "danger" : "warning"} icon={TriangleAlert}>
            {message}
          </Notice>
        ))}
      </div>
      <Card>
        <Section title="Keadaan server">
          <Facts
            items={[
              ["Backup terakhir", <Mono key="backup">{backup.last_success_at ? formatTimestampWIB(backup.last_success_at) : "Belum ada"}</Mono>],
              ["Uji restore terakhir", <Mono key="drill">{backup.last_restore_drill_at ? formatTimestampWIB(backup.last_restore_drill_at) : "Belum ada"}</Mono>],
              ["Kecocokan data", mismatches === 0 ? "Stok, resep, penjualan, dan surat pesanan cocok" : `${formatNumber(mismatches)} data tidak cocok`],
              ["Ukuran database", <Mono key="size">{formatBytes(database.size_bytes)}</Mono>],
              ["Koneksi database", <Mono key="connections">{`${database.connections} dari ${database.max_connections}`}</Mono>],
              ["Disk", <Mono key="disk">{`${disk.used_percent}%, sisa ${formatBytes(disk.free_bytes)}`}</Mono>],
              ["Memori", <Mono key="memory">{`${memory.used_percent}%`}</Mono>],
              ["Beban prosesor", <Mono key="cpu">{`${cpu.load_percent}% (15 menit)`}</Mono>],
            ]}
          />
        </Section>
      </Card>
    </div>
  );
}

function Backups({ onFinished }) {
  const canCreate = useCan()("backup.create");
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(null);
  const load = useCallback(() => listBackups({ page }), [page]);
  const backups = useQuery(load);
  const { reload } = backups;
  const running = (backups.data ?? []).some((backup) => backup.status === "RUNNING");

  // Backup berjalan di latar belakang server; daftar disegarkan sampai selesai.
  const wasRunning = useRef(false);
  useEffect(() => {
    if (wasRunning.current && !running) onFinished();
    wasRunning.current = running;
    if (!running) return;
    const timer = setInterval(reload, POLL_MS);
    return () => clearInterval(timer);
  }, [running, reload, onFinished]);

  async function start() {
    setBusy("start");
    const result = await startBackup();
    setBusy(null);
    if (!notifyResult(result, "Backup dimulai.")) return;
    setPage(1);
    reload();
  }

  async function save(backup) {
    setBusy(backup.id);
    const result = await downloadBackup(backup.id);
    setBusy(null);
    if (!result.ok) return notify(result.error, "error");
    if (await saveFile(result.data.blob, result.data.fileName)) notify("Backup tersimpan. Simpan di luar server ini.");
  }

  const columns = [
    {
      key: "started",
      header: "Dimulai",
      mobile: "title",
      render: (row) => (
        <span className="block">
          <span className="block font-mono text-[13px] font-medium">{formatTimestampWIB(row.started_at)}</span>
          <span className="block text-[12px] text-[#5C5C60]">
            {TYPES[row.type]}
            {row.created_by_name && `, ${row.created_by_name}`}
          </span>
        </span>
      ),
    },
    { key: "size", header: "Ukuran", align: "right", render: (row) => <Mono>{row.size_bytes === null ? "-" : formatBytes(row.size_bytes)}</Mono> },
    { key: "offsite", header: "Salinan di luar server", render: (row) => OFFSITE[row.offsite_status] },
    {
      key: "status",
      header: "Status",
      mobile: "side",
      render: (row) => (
        <span className="inline-flex flex-col gap-1">
          <Badge status={row.status} />
          {row.error_message && <span className="text-[12px] text-[#B91C1C]">{row.error_message}</span>}
        </span>
      ),
    },
    {
      key: "actions",
      header: "",
      align: "right",
      mobile: "actions",
      render: (row) =>
        row.can_download ? (
          <Button variant="soft" size="sm" loading={busy === row.id} onClick={() => save(row)}>
            <FileDown className="w-3.5 h-3.5" strokeWidth={1.85} aria-hidden="true" />
            Unduh
          </Button>
        ) : (
          row.pruned_at && <span className="text-[12px] text-[#5C5C60]">Sudah dihapus sesuai masa simpan</span>
        ),
    },
  ];

  return (
    <Section
      title="Riwayat backup"
      action={
        canCreate && (
          <Button write loading={busy === "start"} disabled={running} onClick={start}>
            <DatabaseBackup className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
            Backup sekarang
          </Button>
        )
      }
    >
      <p className="text-[13px] text-[#5C5C60] max-w-[70ch]">
        Berkasnya terenkripsi. Tanpa kunci pemulihan yang disimpan pemilik, isinya tidak bisa dibuka siapa pun, termasuk pengelola server.
      </p>
      <DataList
        query={backups}
        columns={columns}
        onPage={setPage}
        minWidth={760}
        empty={<EmptyState icon={DatabaseBackup} title="Belum ada backup" />}
      />
    </Section>
  );
}

function RestoreDrills({ onRecorded }) {
  const canRecord = useCan()("backup.restore");
  const input = useRef(null);
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => listRestoreDrills({ page }), [page]);
  const drills = useQuery(load);

  async function record(event) {
    const [file] = event.target.files;
    event.target.value = "";
    if (!file) return;
    let report;
    try {
      report = JSON.parse(await file.text());
    } catch {
      return notify("Berkas ini bukan laporan uji restore. Pilih hasil.json dari perintah restore:check.", "error");
    }
    setBusy(true);
    const result = await recordRestoreDrill(report);
    setBusy(false);
    if (!notifyResult(result, "Hasil uji restore dicatat.")) return;
    drills.reload();
    onRecorded();
  }

  const columns = [
    {
      key: "started",
      header: "Diuji",
      mobile: "title",
      render: (row) => (
        <span className="block">
          <span className="block font-mono text-[13px] font-medium">{formatTimestampWIB(row.started_at)}</span>
          <span className="block font-mono text-[12px] text-[#5C5C60] break-all">{row.file_name}</span>
        </span>
      ),
    },
    { key: "duration", header: "Lama", align: "right", render: (row) => <Mono>{`${formatNumber(Math.round(row.duration_ms / 1000))} detik`}</Mono> },
    { key: "status", header: "Hasil", mobile: "side", render: (row) => <Badge status={row.status} /> },
  ];

  return (
    <Section
      title="Uji restore"
      action={
        canRecord && (
          <>
            <input ref={input} type="file" accept=".json,application/json" aria-label="Berkas hasil uji restore" className="hidden" onChange={record} />
            <Button variant="secondary" write loading={busy} onClick={() => input.current.click()}>
              <ClipboardCheck className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
              Catat uji restore
            </Button>
          </>
        )
      }
    >
      <p className="text-[13px] text-[#5C5C60] max-w-[70ch]">
        Backup baru bisa dipercaya setelah pernah dipulihkan. Pengelola server menjalankan uji restore di database terpisah setiap tiga bulan,
        lalu mencatat berkas hasilnya di sini.
      </p>
      <DataList
        query={drills}
        columns={columns}
        onRowClick={setDetail}
        onPage={setPage}
        minWidth={560}
        empty={<EmptyState icon={ClipboardCheck} title="Belum ada uji restore yang dicatat" />}
      />
      <Drawer open={Boolean(detail)} onClose={() => setDetail(null)} title="Hasil uji restore" subtitle={detail?.file_name}>
        <ul className="divide-y divide-[#EFEFEF]">
          {detail?.details.steps.map((step) => (
            <li key={step.name} className="py-3 flex items-start justify-between gap-3">
              <span className="min-w-0 text-[13px]">
                <span className="block font-medium">{step.name}</span>
                {step.detail && <span className="block text-[12.5px] text-[#5C5C60] break-words">{step.detail}</span>}
              </span>
              <Badge status={step.ok ? "SUCCESS" : "FAILED"} />
            </li>
          ))}
        </ul>
      </Drawer>
    </Section>
  );
}
