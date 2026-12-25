import { getWibTodayISO, shiftISODate } from "../utils/platform";

/**
 * Seed mock data v2 untuk Apotek — sesuai docs/DATA_CONTRACT.md & docs/PRD.md.
 * Seluruh nama pasien dan identitas pembeda bersifat FIKTIF (dummy).
 *
 * Skenario uji yang langsung tersedia:
 * - 10 resep pasien fiktif dengan 4 entitas: prescriptions, prescription_items,
 *   dispensing_logs, dispensing_log_items
 * - 2 pasien bernama sama ("Andi Pratama") dengan patient_identifier berbeda
 *   ("Lahir 12/03/1990" vs "HP •••• 8841")
 * - Resep siap uji kriteria penerimaan (Paracetamol 500mg sisa 7 dari 10)
 * - Resep ACTIVE dengan salah satu item remaining_limit = 0 (rx-003 & rx-005)
 * - 1 resep EXHAUSTED (rx-008 — semua item remaining_limit = 0)
 * - 1 resep EXPIRED (rx-009 — expires_at sudah lewat)
 * - 1 resep ARCHIVED (rx-010 — soft delete, histori lama tetap utuh)
 * - 12 entri dispensing_logs lintas beberapa hari WIB, termasuk 1 log VOIDED (log-008)
 */

const WIB_OFFSET = "+07:00";

function buildWibTimestamp(todayISO, daysAgo, time = "09:00:00") {
  return `${shiftISODate(todayISO, -daysAgo)}T${time}${WIB_OFFSET}`;
}

export function buildSeedEntities(baseDate = new Date()) {
  const todayISO = getWibTodayISO(baseDate);
  const ts = (daysAgo, time) => buildWibTimestamp(todayISO, daysAgo, time);
  const dateOffset = (daysDelta) => shiftISODate(todayISO, daysDelta);

  const prescription_items = [
    // rx-001: Budi Santoso (ACTIVE)
    {
      id: "rxi-001",
      prescription_id: "rx-001",
      medicine_name: "Amlodipine 5mg",
      unit: "Tab",
      dosage_notes: "1x1 pagi hari",
      initial_limit: 30,
      remaining_limit: 20,
    },
    {
      id: "rxi-002",
      prescription_id: "rx-001",
      medicine_name: "Metformin 500mg",
      unit: "Tab",
      dosage_notes: "2x1 sesudah makan",
      initial_limit: 60,
      remaining_limit: 40,
    },
    // rx-002: Andi Pratama #1 (ACTIVE — sisa 7 dari 10 siap uji!)
    {
      id: "rxi-003",
      prescription_id: "rx-002",
      medicine_name: "Paracetamol 500mg",
      unit: "Tab",
      dosage_notes: "3x1 bila demam",
      initial_limit: 10,
      remaining_limit: 7,
    },
    {
      id: "rxi-004",
      prescription_id: "rx-002",
      medicine_name: "Cetirizine 10mg",
      unit: "Tab",
      dosage_notes: "1x1 malam hari",
      initial_limit: 15,
      remaining_limit: 15,
    },
    // rx-003: Andi Pratama #2 (ACTIVE — salah satu item sisa 0)
    {
      id: "rxi-005",
      prescription_id: "rx-003",
      medicine_name: "Omeprazole 20mg",
      unit: "Kapsul",
      dosage_notes: "1x1 sebelum sarapan",
      initial_limit: 20,
      remaining_limit: 10,
    },
    {
      id: "rxi-006",
      prescription_id: "rx-003",
      medicine_name: "Antasida Doen",
      unit: "Tab",
      dosage_notes: "3x1 kunyah bila nyeri",
      initial_limit: 30,
      remaining_limit: 0,
    },
    // rx-004: Siti Rahmawati (ACTIVE — target log VOIDED)
    {
      id: "rxi-007",
      prescription_id: "rx-004",
      medicine_name: "Candesartan 8mg",
      unit: "Tab",
      dosage_notes: "1x1 pagi hari",
      initial_limit: 30,
      remaining_limit: 20,
    },
    {
      id: "rxi-008",
      prescription_id: "rx-004",
      medicine_name: "Simvastatin 10mg",
      unit: "Tab",
      dosage_notes: "1x1 malam hari",
      initial_limit: 20,
      remaining_limit: 10,
    },
    // rx-005: Dewi Lestari (ACTIVE — 1 item botol sisa 0, 1 item masih bersisa)
    {
      id: "rxi-009",
      prescription_id: "rx-005",
      medicine_name: "Ambroxol Sirup 15mg/5ml",
      unit: "Botol",
      dosage_notes: "3x1 sendok takar",
      initial_limit: 2,
      remaining_limit: 0,
    },
    {
      id: "rxi-010",
      prescription_id: "rx-005",
      medicine_name: "Vitamin C 500mg",
      unit: "Tab",
      dosage_notes: "1x1 sesudah makan",
      initial_limit: 20,
      remaining_limit: 12,
    },
    // rx-006: Hendra Gunawan (ACTIVE — belum pernah diambil, tanpa tanggal kedaluwarsa)
    {
      id: "rxi-011",
      prescription_id: "rx-006",
      medicine_name: "Lansoprazole 30mg",
      unit: "Kapsul",
      dosage_notes: "1x1 pagi sebelum makan",
      initial_limit: 14,
      remaining_limit: 14,
    },
    {
      id: "rxi-012",
      prescription_id: "rx-006",
      medicine_name: "Domperidone 10mg",
      unit: "Tab",
      dosage_notes: "3x1 sebelum makan",
      initial_limit: 21,
      remaining_limit: 21,
    },
    // rx-007: Maya Puspita (ACTIVE — hampir habis, 4/30)
    {
      id: "rxi-013",
      prescription_id: "rx-007",
      medicine_name: "Salbutamol 2mg",
      unit: "Tab",
      dosage_notes: "3x1 bila sesak",
      initial_limit: 30,
      remaining_limit: 4,
    },
    // rx-008: Rina Wulandari (EXHAUSTED — seluruh item 0)
    {
      id: "rxi-014",
      prescription_id: "rx-008",
      medicine_name: "Ibuprofen 400mg",
      unit: "Tab",
      dosage_notes: "3x1 sesudah makan",
      initial_limit: 15,
      remaining_limit: 0,
    },
    {
      id: "rxi-015",
      prescription_id: "rx-008",
      medicine_name: "Vitamin B Complex",
      unit: "Tab",
      dosage_notes: "1x1 pagi hari",
      initial_limit: 15,
      remaining_limit: 0,
    },
    // rx-009: Fajar Nugroho (EXPIRED — melewati expires_at)
    {
      id: "rxi-016",
      prescription_id: "rx-009",
      medicine_name: "Captopril 12.5mg",
      unit: "Tab",
      dosage_notes: "2x1 sebelum makan",
      initial_limit: 30,
      remaining_limit: 15,
    },
    {
      id: "rxi-017",
      prescription_id: "rx-009",
      medicine_name: "Asam Folat 1mg",
      unit: "Tab",
      dosage_notes: "1x1 sesudah makan",
      initial_limit: 30,
      remaining_limit: 20,
    },
    // rx-010: Nadia Permata (ARCHIVED — histori lama tetap utuh)
    {
      id: "rxi-018",
      prescription_id: "rx-010",
      medicine_name: "Loratadine 10mg",
      unit: "Tab",
      dosage_notes: "1x1 malam bila perlu",
      initial_limit: 10,
      remaining_limit: 4,
    },
  ];

  const prescriptions = [
    {
      id: "rx-001",
      prescription_no: "RX-2612-001",
      patient_name: "Budi Santoso",
      patient_identifier: "HP •••• 0101",
      notes: "Ambil bertahap sesuai jadwal kontrol bulanan",
      expires_at: dateOffset(65),
      status: "ACTIVE",
      version: 3,
      created_at: ts(5, "09:15:00"),
      updated_at: ts(1, "14:30:12"),
    },
    {
      id: "rx-002",
      prescription_no: "RX-2612-002",
      patient_name: "Andi Pratama",
      patient_identifier: "Lahir 12/03/1990",
      notes: "Nama ganda #1 — verifikasi tanggal lahir sebelum penyerahan",
      expires_at: dateOffset(45),
      status: "ACTIVE",
      version: 2,
      created_at: ts(2, "08:40:00"),
      updated_at: ts(0, "07:55:00"),
    },
    {
      id: "rx-003",
      prescription_no: "RX-2612-003",
      patient_name: "Andi Pratama",
      patient_identifier: "HP •••• 8841",
      notes: "Nama ganda #2 — verifikasi 4 digit terakhir no. HP",
      expires_at: dateOffset(50),
      status: "ACTIVE",
      version: 2,
      created_at: ts(6, "11:10:00"),
      updated_at: ts(2, "13:20:00"),
    },
    {
      id: "rx-004",
      prescription_no: "RX-2612-004",
      patient_name: "Siti Rahmawati",
      patient_identifier: "HP •••• 2460",
      notes: "Minum sesudah makan, pantau tekanan darah mingguan",
      expires_at: dateOffset(30),
      status: "ACTIVE",
      version: 4,
      created_at: ts(7, "10:00:00"),
      updated_at: ts(2, "11:02:00"),
    },
    {
      id: "rx-005",
      prescription_no: "RX-2612-005",
      patient_name: "Dewi Lestari",
      patient_identifier: "Lahir 08/11/1986",
      notes: "Resep kombinasi sirup dan tablet; simpan sirup di tempat sejuk",
      expires_at: dateOffset(40),
      status: "ACTIVE",
      version: 2,
      created_at: ts(3, "09:20:00"),
      updated_at: ts(1, "16:05:00"),
    },
    {
      id: "rx-006",
      prescription_no: "RX-2612-006",
      patient_name: "Hendra Gunawan",
      patient_identifier: "HP •••• 5519",
      notes: "Boleh diambil bertahap selama masa perawatan lambung",
      expires_at: null,
      status: "ACTIVE",
      version: 1,
      created_at: ts(1, "08:30:00"),
      updated_at: ts(1, "08:30:00"),
    },
    {
      id: "rx-007",
      prescription_no: "RX-2612-007",
      patient_name: "Maya Puspita",
      patient_identifier: "Lahir 21/07/1995",
      notes: "Sisa kuota tinggal sedikit — sarankan kontrol ulang dokter",
      expires_at: dateOffset(14),
      status: "ACTIVE",
      version: 2,
      created_at: ts(9, "13:05:00"),
      updated_at: ts(3, "16:15:00"),
    },
    {
      id: "rx-008",
      prescription_no: "RX-2612-008",
      patient_name: "Rina Wulandari",
      patient_identifier: "HP •••• 7732",
      notes: "Seluruh kuota obat telah selesai diambil",
      expires_at: dateOffset(25),
      status: "EXHAUSTED",
      version: 3,
      created_at: ts(10, "09:00:00"),
      updated_at: ts(6, "11:20:00"),
    },
    {
      id: "rx-009",
      prescription_no: "RX-2611-014",
      patient_name: "Fajar Nugroho",
      patient_identifier: "Lahir 19/09/1982",
      notes: "Resep melewati batas kedaluwarsa, diperlukan resep dokter baru",
      expires_at: dateOffset(-15),
      status: "EXPIRED",
      version: 2,
      created_at: ts(45, "10:20:00"),
      updated_at: ts(12, "09:30:00"),
    },
    {
      id: "rx-010",
      prescription_no: "RX-2611-009",
      patient_name: "Nadia Permata",
      patient_identifier: "HP •••• 3904",
      notes: "Diarsipkan karena pasien berganti rejimen terapi baru",
      expires_at: dateOffset(-3),
      status: "ARCHIVED",
      version: 3,
      created_at: ts(30, "08:50:00"),
      updated_at: ts(10, "17:00:00"),
    },
  ];

  const dispensing_log_items = [
    // log-001 (rx-010 ARCHIVED)
    {
      id: "logi-001",
      dispensing_log_id: "log-001",
      prescription_item_id: "rxi-018",
      medicine_name: "Loratadine 10mg",
      unit: "Tab",
      qty_taken: 6,
      remaining_after: 4,
    },
    // log-002 (rx-009 EXPIRED)
    {
      id: "logi-002",
      dispensing_log_id: "log-002",
      prescription_item_id: "rxi-016",
      medicine_name: "Captopril 12.5mg",
      unit: "Tab",
      qty_taken: 15,
      remaining_after: 15,
    },
    {
      id: "logi-003",
      dispensing_log_id: "log-002",
      prescription_item_id: "rxi-017",
      medicine_name: "Asam Folat 1mg",
      unit: "Tab",
      qty_taken: 10,
      remaining_after: 20,
    },
    // log-003 (rx-008 partial)
    {
      id: "logi-004",
      dispensing_log_id: "log-003",
      prescription_item_id: "rxi-014",
      medicine_name: "Ibuprofen 400mg",
      unit: "Tab",
      qty_taken: 10,
      remaining_after: 5,
    },
    {
      id: "logi-005",
      dispensing_log_id: "log-003",
      prescription_item_id: "rxi-015",
      medicine_name: "Vitamin B Complex",
      unit: "Tab",
      qty_taken: 10,
      remaining_after: 5,
    },
    // log-004 (rx-008 exhausted)
    {
      id: "logi-006",
      dispensing_log_id: "log-004",
      prescription_item_id: "rxi-014",
      medicine_name: "Ibuprofen 400mg",
      unit: "Tab",
      qty_taken: 5,
      remaining_after: 0,
    },
    {
      id: "logi-007",
      dispensing_log_id: "log-004",
      prescription_item_id: "rxi-015",
      medicine_name: "Vitamin B Complex",
      unit: "Tab",
      qty_taken: 5,
      remaining_after: 0,
    },
    // log-005 (rx-004 Siti Rahmawati)
    {
      id: "logi-008",
      dispensing_log_id: "log-005",
      prescription_item_id: "rxi-007",
      medicine_name: "Candesartan 8mg",
      unit: "Tab",
      qty_taken: 10,
      remaining_after: 20,
    },
    {
      id: "logi-009",
      dispensing_log_id: "log-005",
      prescription_item_id: "rxi-008",
      medicine_name: "Simvastatin 10mg",
      unit: "Tab",
      qty_taken: 10,
      remaining_after: 10,
    },
    // log-006 (rx-001 Budi Santoso)
    {
      id: "logi-010",
      dispensing_log_id: "log-006",
      prescription_item_id: "rxi-001",
      medicine_name: "Amlodipine 5mg",
      unit: "Tab",
      qty_taken: 10,
      remaining_after: 20,
    },
    // log-007 (rx-007 Maya Puspita)
    {
      id: "logi-011",
      dispensing_log_id: "log-007",
      prescription_item_id: "rxi-013",
      medicine_name: "Salbutamol 2mg",
      unit: "Tab",
      qty_taken: 26,
      remaining_after: 4,
    },
    // log-008 (rx-004 Siti Rahmawati — VOIDED)
    {
      id: "logi-012",
      dispensing_log_id: "log-008",
      prescription_item_id: "rxi-008",
      medicine_name: "Simvastatin 10mg",
      unit: "Tab",
      qty_taken: 5,
      remaining_after: 5,
    },
    // log-009 (rx-003 Andi Pratama #2 — Antasida habis!)
    {
      id: "logi-013",
      dispensing_log_id: "log-009",
      prescription_item_id: "rxi-005",
      medicine_name: "Omeprazole 20mg",
      unit: "Kapsul",
      qty_taken: 10,
      remaining_after: 10,
    },
    {
      id: "logi-014",
      dispensing_log_id: "log-009",
      prescription_item_id: "rxi-006",
      medicine_name: "Antasida Doen",
      unit: "Tab",
      qty_taken: 30,
      remaining_after: 0,
    },
    // log-010 (rx-001 Budi Santoso)
    {
      id: "logi-015",
      dispensing_log_id: "log-010",
      prescription_item_id: "rxi-002",
      medicine_name: "Metformin 500mg",
      unit: "Tab",
      qty_taken: 20,
      remaining_after: 40,
    },
    // log-011 (rx-005 Dewi Lestari — Ambroxol habis!)
    {
      id: "logi-016",
      dispensing_log_id: "log-011",
      prescription_item_id: "rxi-009",
      medicine_name: "Ambroxol Sirup 15mg/5ml",
      unit: "Botol",
      qty_taken: 2,
      remaining_after: 0,
    },
    {
      id: "logi-017",
      dispensing_log_id: "log-011",
      prescription_item_id: "rxi-010",
      medicine_name: "Vitamin C 500mg",
      unit: "Tab",
      qty_taken: 8,
      remaining_after: 12,
    },
    // log-012 (rx-002 Andi Pratama #1 — HARI INI, sisa Paracetamol menjadi 7 dari 10)
    {
      id: "logi-018",
      dispensing_log_id: "log-012",
      prescription_item_id: "rxi-003",
      medicine_name: "Paracetamol 500mg",
      unit: "Tab",
      qty_taken: 3,
      remaining_after: 7,
    },
  ];

  const dispensing_logs = [
    {
      id: "log-001",
      prescription_id: "rx-010",
      prescription_no: "RX-2611-009",
      patient_name: "Nadia Permata",
      patient_identifier: "HP •••• 3904",
      dispensed_at: ts(18, "10:15:00"),
      operator_name: "Apt. Rina",
      notes: "Pengambilan awal sebelum pergantian terapi",
      status: "COMPLETED",
      void_reason: null,
      voided_at: null,
      voided_by: null,
    },
    {
      id: "log-002",
      prescription_id: "rx-009",
      prescription_no: "RX-2611-014",
      patient_name: "Fajar Nugroho",
      patient_identifier: "Lahir 19/09/1982",
      dispensed_at: ts(12, "09:30:00"),
      operator_name: "Apt. Raka",
      notes: "Diambil oleh pasien langsung",
      status: "COMPLETED",
      void_reason: null,
      voided_at: null,
      voided_by: null,
    },
    {
      id: "log-003",
      prescription_id: "rx-008",
      prescription_no: "RX-2612-008",
      patient_name: "Rina Wulandari",
      patient_identifier: "HP •••• 7732",
      dispensed_at: ts(8, "14:05:00"),
      operator_name: "Apt. Rina",
      notes: "Pengambilan tahap pertama",
      status: "COMPLETED",
      void_reason: null,
      voided_at: null,
      voided_by: null,
    },
    {
      id: "log-004",
      prescription_id: "rx-008",
      prescription_no: "RX-2612-008",
      patient_name: "Rina Wulandari",
      patient_identifier: "HP •••• 7732",
      dispensed_at: ts(6, "11:20:00"),
      operator_name: "Apt. Raka",
      notes: "Pengambilan sisa akhir — seluruh kuota resep habis",
      status: "COMPLETED",
      void_reason: null,
      voided_at: null,
      voided_by: null,
    },
    {
      id: "log-005",
      prescription_id: "rx-004",
      prescription_no: "RX-2612-004",
      patient_name: "Siti Rahmawati",
      patient_identifier: "HP •••• 2460",
      dispensed_at: ts(5, "15:40:00"),
      operator_name: "Apt. Rina",
      notes: "Pengambilan rutin bulanan",
      status: "COMPLETED",
      void_reason: null,
      voided_at: null,
      voided_by: null,
    },
    {
      id: "log-006",
      prescription_id: "rx-001",
      prescription_no: "RX-2612-001",
      patient_name: "Budi Santoso",
      patient_identifier: "HP •••• 0101",
      dispensed_at: ts(4, "09:50:00"),
      operator_name: "Apt. Raka",
      notes: "Ambil stok 10 hari pertama",
      status: "COMPLETED",
      void_reason: null,
      voided_at: null,
      voided_by: null,
    },
    {
      id: "log-007",
      prescription_id: "rx-007",
      prescription_no: "RX-2612-007",
      patient_name: "Maya Puspita",
      patient_identifier: "Lahir 21/07/1995",
      dispensed_at: ts(3, "16:15:00"),
      operator_name: "Apt. Rina",
      notes: "Diingatkan untuk jadwal kontrol berikutnya",
      status: "COMPLETED",
      void_reason: null,
      voided_at: null,
      voided_by: null,
    },
    {
      id: "log-008",
      prescription_id: "rx-004",
      prescription_no: "RX-2612-004",
      patient_name: "Siti Rahmawati",
      patient_identifier: "HP •••• 2460",
      dispensed_at: ts(2, "10:45:00"),
      operator_name: "Apt. Raka",
      notes: "Catatan awal pengambilan Simvastatin",
      status: "VOIDED",
      void_reason:
        "Salah input jumlah pengambilan, pasien belum mengambil Simvastatin hari itu",
      voided_at: ts(2, "11:02:00"),
      voided_by: "Apt. Rina",
    },
    {
      id: "log-009",
      prescription_id: "rx-003",
      prescription_no: "RX-2612-003",
      patient_name: "Andi Pratama",
      patient_identifier: "HP •••• 8841",
      dispensed_at: ts(2, "13:20:00"),
      operator_name: "Apt. Rina",
      notes: "Identitas HP •••• 8841 sudah diverifikasi",
      status: "COMPLETED",
      void_reason: null,
      voided_at: null,
      voided_by: null,
    },
    {
      id: "log-010",
      prescription_id: "rx-001",
      prescription_no: "RX-2612-001",
      patient_name: "Budi Santoso",
      patient_identifier: "HP •••• 0101",
      dispensed_at: ts(1, "14:30:12"),
      operator_name: "Apt. Rina",
      notes: "Diambil langsung oleh pasien",
      status: "COMPLETED",
      void_reason: null,
      voided_at: null,
      voided_by: null,
    },
    {
      id: "log-011",
      prescription_id: "rx-005",
      prescription_no: "RX-2612-005",
      patient_name: "Dewi Lestari",
      patient_identifier: "Lahir 08/11/1986",
      dispensed_at: ts(1, "16:05:00"),
      operator_name: "Apt. Raka",
      notes: "Ambroxol sirup diambil seluruhnya (2 botol)",
      status: "COMPLETED",
      void_reason: null,
      voided_at: null,
      voided_by: null,
    },
    {
      id: "log-012",
      prescription_id: "rx-002",
      prescription_no: "RX-2612-002",
      patient_name: "Andi Pratama",
      patient_identifier: "Lahir 12/03/1990",
      dispensed_at: ts(0, "07:55:00"),
      operator_name: "Apt. Rina",
      notes: "Identitas lahir 12/03/1990 terverifikasi; sisa Paracetamol 7 tab",
      status: "COMPLETED",
      void_reason: null,
      voided_at: null,
      voided_by: null,
    },
  ];

  return {
    prescriptions,
    prescription_items,
    dispensing_logs,
    dispensing_log_items,
  };
}

const INITIAL_FLAT = buildSeedEntities();

export const SEED_PRESCRIPTIONS = INITIAL_FLAT.prescriptions;
export const SEED_PRESCRIPTION_ITEMS = INITIAL_FLAT.prescription_items;
export const SEED_DISPENSING_LOGS = INITIAL_FLAT.dispensing_logs;
export const SEED_DISPENSING_LOG_ITEMS = INITIAL_FLAT.dispensing_log_items;

/**
 * Assemble nested store matching docs/DATA_CONTRACT.md payload shapes.
 */
export function createInitialStore(baseDate = new Date()) {
  const {
    prescriptions,
    prescription_items,
    dispensing_logs,
    dispensing_log_items,
  } = buildSeedEntities(baseDate);

  return {
    prescriptions: prescriptions.map((rx) => ({
      ...rx,
      items: prescription_items.filter((item) => item.prescription_id === rx.id),
    })),
    dispensing_logs: dispensing_logs.map((log) => ({
      ...log,
      items: dispensing_log_items.filter(
        (item) => item.dispensing_log_id === log.id
      ),
    })),
  };
}
