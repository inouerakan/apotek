import type { FastifyInstance } from "fastify";
import { defineRoutes } from "../../common/route.js";
import { idParams } from "../../common/validation.js";
import * as schemas from "./medicines.schemas.js";
import * as service from "./medicines.service.js";

export function medicineRoutes(app: FastifyInstance) {
  const route = defineRoutes(app, "Obat");

  route({
    method: "GET",
    url: "/medicines",
    access: "medicines.read",
    summary: "Cari obat; field harga mengikuti izin",
    query: schemas.listMedicinesQuery,
    handler: ({ ctx, query }) => service.listMedicines(ctx, query),
  });
  route({
    method: "GET",
    url: "/medicines/:id",
    access: "medicines.read",
    summary: "Detail obat dan konversi satuannya",
    params: idParams,
    handler: ({ ctx, params }) => service.getMedicine(ctx, params.id),
  });
  route({
    method: "GET",
    url: "/medicines/:id/stock",
    access: "medicines.read",
    summary: "Stok tersedia",
    params: idParams,
    handler: ({ ctx, params }) => service.getMedicineStock(ctx, params.id),
  });
  route({
    method: "POST",
    url: "/medicines",
    access: "medicines.create",
    summary: "Menambah obat",
    body: schemas.createMedicineBody,
    status: 201,
    handler: ({ ctx, body }) => service.createMedicine(ctx, body),
  });
  route({
    method: "PATCH",
    url: "/medicines/:id",
    access: "medicines.update",
    summary: "Mengubah obat",
    params: idParams,
    body: schemas.updateMedicineBody,
    handler: ({ ctx, params, body }) => service.updateMedicine(ctx, params.id, body),
  });
  route({
    method: "PUT",
    url: "/medicines/:id/conversions",
    access: "medicines.update",
    summary: "Mengganti konversi satuan obat",
    params: idParams,
    body: schemas.conversionsBody,
    handler: ({ ctx, params, body }) => service.setConversions(ctx, params.id, body.conversions),
  });
  route({
    method: "POST",
    url: "/medicines/:id/archive",
    access: "medicines.archive",
    summary: "Mengarsipkan obat yang stoknya sudah habis",
    params: idParams,
    handler: ({ ctx, params }) => service.archiveMedicine(ctx, params.id),
  });
  route({
    method: "POST",
    url: "/medicines/:id/restore",
    access: "medicines.archive",
    summary: "Mengembalikan obat dari arsip",
    params: idParams,
    handler: ({ ctx, params }) => service.restoreMedicine(ctx, params.id),
  });
  route({
    method: "GET",
    url: "/medicine-categories",
    access: "medicines.read",
    summary: "Daftar kategori obat",
    handler: ({ ctx }) => service.listCategories(ctx),
  });
  route({
    method: "POST",
    url: "/medicine-categories",
    access: "medicines.create",
    summary: "Menambah kategori",
    body: schemas.categoryBody,
    status: 201,
    handler: ({ ctx, body }) => service.createCategory(ctx, body),
  });
  route({
    method: "PATCH",
    url: "/medicine-categories/:id",
    access: "medicines.update",
    summary: "Mengubah kategori",
    params: idParams,
    body: schemas.updateCategoryBody,
    handler: ({ ctx, params, body }) => service.updateCategory(ctx, params.id, body),
  });
  route({
    method: "GET",
    url: "/units",
    access: "medicines.read",
    summary: "Daftar satuan",
    handler: ({ ctx }) => service.listUnits(ctx),
  });
  route({
    method: "POST",
    url: "/units",
    access: "medicines.create",
    summary: "Menambah satuan",
    body: schemas.unitBody,
    status: 201,
    handler: ({ ctx, body }) => service.createUnit(ctx, body),
  });
  route({
    method: "PATCH",
    url: "/units/:id",
    access: "medicines.update",
    summary: "Mengubah nama atau presisi satuan",
    params: idParams,
    body: schemas.updateUnitBody,
    handler: ({ ctx, params, body }) => service.updateUnit(ctx, params.id, body),
  });
}
