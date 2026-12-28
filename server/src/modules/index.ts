import type { FastifyInstance } from "fastify";
import { auditRoutes } from "./audit/audit.routes.js";
import { authRoutes } from "./auth/auth.routes.js";
import { dispensingRoutes } from "./dispensing/dispensing.routes.js";
import { doctorRoutes } from "./doctors/doctors.routes.js";
import { documentRoutes } from "./documents/documents.routes.js";
import { inventoryRoutes } from "./inventory/inventory.routes.js";
import { medicineRoutes } from "./medicines/medicines.routes.js";
import { patientRoutes } from "./patients/patients.routes.js";
import { pharmacySettingsRoutes } from "./pharmacy-settings/pharmacy-settings.routes.js";
import { prescriptionRoutes } from "./prescriptions/prescriptions.routes.js";
import { pricingRoutes } from "./pricing/pricing.routes.js";
import { purchaseRoutes } from "./purchases/purchases.routes.js";
import { saleRoutes } from "./sales/sales.routes.js";
import { supplierRoutes } from "./suppliers/suppliers.routes.js";
import { userRoutes } from "./users/users.routes.js";

export function registerModules(api: FastifyInstance) {
  authRoutes(api);
  userRoutes(api);
  auditRoutes(api);
  patientRoutes(api);
  doctorRoutes(api);
  medicineRoutes(api);
  pricingRoutes(api);
  supplierRoutes(api);
  purchaseRoutes(api);
  inventoryRoutes(api);
  prescriptionRoutes(api);
  saleRoutes(api);
  dispensingRoutes(api);
  documentRoutes(api);
  pharmacySettingsRoutes(api);
}
