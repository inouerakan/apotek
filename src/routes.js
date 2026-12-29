import {
  ChartColumn,
  ClipboardList,
  LayoutGrid,
  PackagePlus,
  Pill,
  ReceiptText,
  Settings,
  ShoppingCart,
  Users,
} from "lucide-react";
import { can } from "./services/session";

const PRESCRIPTION_ACCESS = ["prescriptions.read.all", "prescriptions.read.own", "dispensing.create"];

/**
 * Menu aplikasi, sesuai urutan tampil. Izin di sini hanya menentukan menu yang terlihat; server tetap memeriksa
 * izin di setiap permintaan. Di ponsel, empat menu pertama tampil di bawah dan sisanya di "Lainnya".
 */
const PAGES = [
  { id: "resep", label: "Resep", icon: ClipboardList, permission: PRESCRIPTION_ACCESS },
  { id: "kasir", label: "Kasir", icon: ShoppingCart, permission: "sales.create" },
  { id: "pasien", label: "Pasien", icon: Users, permission: "patients.read" },
  { id: "obat", label: "Obat", icon: Pill, permission: "medicines.read" },
  { id: "pembelian", label: "Pembelian", icon: PackagePlus, permission: ["purchases.read", "purchase_orders.read", "suppliers.read"] },
  { id: "histori", label: "Histori", icon: ReceiptText, permission: ["sales.read", "dispensing.read"] },
  { id: "ringkasan", label: "Ringkasan", icon: LayoutGrid, permission: "dashboard.read" },
  {
    id: "laporan",
    label: "Laporan",
    icon: ChartColumn,
    permission: [
      "reports.operational.read",
      "reports.finance.read",
      "reports.export",
      "sales.read",
      "prescriptions.read.all",
      "prescriptions.read.own",
    ],
  },
  { id: "pengaturan", label: "Pengaturan", icon: Settings },
];

const HOME_BY_ROLE = { CASHIER: "kasir" };

export const pagesFor = (user) => PAGES.filter((page) => can(user, page.permission));

/** Halaman pertama setelah masuk. */
export function homeFor(user) {
  const pages = pagesFor(user);
  const preferred = user.roles.length === 1 ? HOME_BY_ROLE[user.roles[0]] : undefined;
  return pages.some((page) => page.id === preferred) ? preferred : pages[0].id;
}
