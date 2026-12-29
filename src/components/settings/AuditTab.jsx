import React, { useCallback, useState } from "react";
import { FileClock } from "lucide-react";
import { useCan, useQuery } from "../../hooks/useApp";
import { listAuditLogs } from "../../services";
import { AUDIT_ACTIONS, AUDIT_ENTITIES, auditChanges } from "../../utils/audit";
import { formatTimestampWIB } from "../../utils/dates";
import { formatNumber } from "../../utils/format";
import { DataList, EmptyState, Facts, PeriodFilter, Section, Toolbar, periodOf } from "../common";
import { Drawer, SelectInput } from "../ui";

const actionOf = (row) => AUDIT_ACTIONS[row.action] ?? row.action;
const entityOf = (row) => [AUDIT_ENTITIES[row.entity_type] ?? row.entity_type, row.entity_label].filter(Boolean).join(": ");
const actorOf = (row) => (row.actor_name ? `${row.actor_name} (${row.actor_username})` : row.after?.username ? `Tidak dikenal (${row.after.username})` : "Sistem");

const COLUMNS = [
  { key: "time", header: "Waktu", render: (row) => <span className="font-mono text-[12.5px]">{formatTimestampWIB(row.created_at)}</span> },
  { key: "action", header: "Tindakan", mobile: "title", render: (row) => <span className="font-semibold">{actionOf(row)}</span> },
  { key: "entity", header: "Objek", render: (row) => <span className="break-words">{entityOf(row)}</span> },
  { key: "actor", header: "Oleh", render: actorOf },
];

export function AuditTab() {
  const allow = useCan();
  const [period, setPeriod] = useState(() => periodOf("7d"));
  const [entityType, setEntityType] = useState("");
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState(null);
  const { dateFrom, dateTo } = period;
  const load = useCallback(() => listAuditLogs({ dateFrom, dateTo, entityType, page }), [dateFrom, dateTo, entityType, page]);
  const logs = useQuery(load);

  // Server menyembunyikan jenis ini dari yang tidak berhak, jadi saringannya juga tidak ditawarkan.
  const hidden = [...(allow("roles.manage") ? [] : ["user", "role", "backup"]), ...(allow("pricing.read") ? [] : ["medicine_price", "purchase_invoice"])];
  const entities = Object.entries(AUDIT_ENTITIES).filter(([value]) => !hidden.includes(value));

  return (
    <div className="space-y-4">
      <Toolbar>
        <PeriodFilter
          value={period}
          allowAll
          onChange={(next) => {
            setPeriod(next);
            setPage(1);
          }}
        />
        <SelectInput
          aria-label="Jenis objek"
          value={entityType}
          options={[{ value: "", label: "Semua jenis" }, ...entities.map(([value, label]) => ({ value, label }))]}
          onChange={(event) => {
            setEntityType(event.target.value);
            setPage(1);
          }}
          className="sm:w-[210px]"
          selectClassName="bg-white"
        />
        {logs.meta && <span className="md:ml-auto text-[12.5px] font-mono text-[#5C5C60]">{formatNumber(logs.meta.total)} catatan</span>}
      </Toolbar>
      <DataList
        query={logs}
        columns={COLUMNS}
        onRowClick={setDetail}
        onPage={setPage}
        minWidth={760}
        empty={<EmptyState icon={FileClock} title="Tidak ada catatan pada saringan ini" />}
      />
      <Drawer
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={detail && actionOf(detail)}
        subtitle={detail && entityOf(detail)}
        widthClass="md:max-w-[560px]"
      >
        {detail && <AuditDetail row={detail} />}
      </Drawer>
    </div>
  );
}

function AuditDetail({ row }) {
  const changes = auditChanges(row);
  return (
    <div className="space-y-6">
      <Facts
        items={[
          ["Waktu", formatTimestampWIB(row.created_at)],
          ["Oleh", actorOf(row)],
          ...(row.reason ? [["Alasan", row.reason]] : []),
          ...(row.ip_address ? [["Alamat IP", <span key="ip" className="font-mono">{row.ip_address}</span>]] : []),
        ]}
      />
      {changes.length > 0 && (
        <Section title={row.before ? "Yang berubah" : "Isi yang dicatat"}>
          <dl className="divide-y divide-[#EFEFEF]">
            {changes.map(({ label, before, after, isDifference }) => (
              <div key={label} className="py-2.5 text-[13px]">
                <dt className="text-[12px] text-[#5C5C60]">{label}</dt>
                {before !== null && (
                  <dd className="whitespace-pre-line break-words text-[#5C5C60]">
                    <span className="text-[12px]">{isDifference ? "Dicabut" : "Sebelum"}: </span>
                    {before}
                  </dd>
                )}
                <dd className="whitespace-pre-line break-words font-medium">
                  {before !== null && <span className="text-[12px] font-normal text-[#5C5C60]">{isDifference ? "Ditambah" : "Sesudah"}: </span>}
                  {after}
                </dd>
              </div>
            ))}
          </dl>
        </Section>
      )}
    </div>
  );
}
