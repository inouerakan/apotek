import type { FastifyInstance } from "fastify";
import { defineRoutes } from "../../common/route.js";
import { idParams } from "../../common/validation.js";
import * as schemas from "./patients.schemas.js";
import * as service from "./patients.service.js";

export function patientRoutes(app: FastifyInstance) {
  const route = defineRoutes(app, "Pasien");

  route({
    method: "GET",
    url: "/patients",
    access: "patients.read",
    summary: "Cari pasien lewat No. RM, nama, atau telepon",
    query: schemas.listPatientsQuery,
    handler: ({ ctx, query }) => service.listPatients(ctx, query),
  });
  route({
    method: "GET",
    url: "/patients/:id",
    access: "patients.read",
    summary: "Detail pasien",
    params: idParams,
    handler: ({ ctx, params }) => service.getPatient(ctx, params.id),
  });
  route({
    method: "POST",
    url: "/patients",
    access: "patients.create",
    summary: "Menambah pasien; No. RM dibuat server bila dikosongkan",
    body: schemas.createPatientBody,
    status: 201,
    handler: ({ ctx, body }) => service.createPatient(ctx, body),
  });
  route({
    method: "PATCH",
    url: "/patients/:id",
    access: "patients.update",
    summary: "Mengubah pasien",
    params: idParams,
    body: schemas.updatePatientBody,
    handler: ({ ctx, params, body }) => service.updatePatient(ctx, params.id, body),
  });
  route({
    method: "POST",
    url: "/patients/:id/archive",
    access: "patients.archive",
    summary: "Mengarsipkan pasien",
    params: idParams,
    handler: ({ ctx, params }) => service.archivePatient(ctx, params.id),
  });
  route({
    method: "POST",
    url: "/patients/:id/restore",
    access: "patients.archive",
    summary: "Mengembalikan pasien dari arsip",
    params: idParams,
    handler: ({ ctx, params }) => service.restorePatient(ctx, params.id),
  });
}
