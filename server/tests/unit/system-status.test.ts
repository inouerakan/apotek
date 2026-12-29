import { describe, expect, it } from "vitest";
import { alertsFor, type Health } from "../../src/modules/backups/system-status.js";

const now = new Date("2026-06-16T03:00:00Z");
const ago = (hours: number) => new Date(now.getTime() - hours * 3_600_000);
const healthy: Health = {
  now,
  backupConfigured: true,
  schedulerEnabled: true,
  offsiteEnabled: true,
  lastRunFailed: false,
  lastSuccessAt: ago(5),
  lastDrillAt: ago(24 * 30),
  violations: 0,
  diskUsedPercent: 40,
  memoryUsedPercent: 60,
  cpuLoadPercent: 30,
  connectionsUsedPercent: 10,
};
const codes = (change: Partial<Health>) => alertsFor({ ...healthy, ...change }).map((alert) => `${alert.level}:${alert.code}`);

describe("peringatan sistem", () => {
  it("diam saat semuanya sehat", () => expect(codes({})).toEqual([]));

  it.each([
    [{ lastSuccessAt: ago(25) }, []],
    [{ lastSuccessAt: ago(27) }, ["critical:BACKUP_STALE"]],
    [{ lastSuccessAt: null }, ["critical:BACKUP_STALE"]],
    [{ lastRunFailed: true }, ["critical:BACKUP_FAILED"]],
    [{ backupConfigured: false, lastSuccessAt: null, schedulerEnabled: false }, ["critical:BACKUP_NOT_CONFIGURED"]],
    [{ schedulerEnabled: false }, ["warning:SCHEDULER_OFF"]],
    [{ offsiteEnabled: false }, ["warning:OFFSITE_DISABLED"]],
    [{ lastDrillAt: ago(24 * 101) }, ["warning:RESTORE_UNTESTED"]],
    [{ violations: 1 }, ["critical:DATA_MISMATCH"]],
    [{ diskUsedPercent: 71 }, ["warning:DISK_HIGH"]],
    [{ diskUsedPercent: 86 }, ["critical:DISK_FULL"]],
    [{ memoryUsedPercent: 91 }, ["warning:MEMORY_HIGH"]],
    [{ cpuLoadPercent: 91 }, ["warning:CPU_HIGH"]],
    [{ connectionsUsedPercent: 81 }, ["warning:CONNECTIONS_HIGH"]],
  ] as [Partial<Health>, string[]][])("%o → %o", (change, expected) => expect(codes(change)).toEqual(expected));
});
