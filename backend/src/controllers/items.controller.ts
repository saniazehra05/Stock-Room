import type { Request, Response } from "express";
import { prisma } from "../config/database";
import { ApiError } from "../errors/api-error";
import { writeAuditLog } from "../lib/audit";
import { createMedicine, listMedicines } from "../services/items.service";
import { createMedicineSchema, updateMedicineSchema } from "../validators/items.validator";

export async function list(req: Request, res: Response): Promise<void> {
  const rawQuery = req.query.q ?? req.query.search;
  const query = typeof rawQuery === "string" ? rawQuery.trim() : "";
  res.json({ items: await listMedicines(query) });
}

export async function create(req: Request, res: Response): Promise<void> {
  const body = createMedicineSchema.parse(req.body);
  const barcodes = body.packSizes
    .map((pack) => pack.barcode?.trim())
    .filter((barcode): barcode is string => Boolean(barcode));

  if (new Set(barcodes).size !== barcodes.length) {
    res.status(400).json({
      error: { code: "DUPLICATE_BARCODE", message: "Duplicate barcode within pack sizes." },
    });
    return;
  }

  const item = await createMedicine(body);
  res.status(201).json({ item });
}

export async function getById(req: Request, res: Response): Promise<void> {
  const id = typeof req.params.id === "string" ? req.params.id : "";
  if (!id) throw new ApiError(400, "VALIDATION_ERROR", "Item ID is required.");
  const item = await prisma.medicine.findFirst({
    where: { id },
    include: { packSizes: { orderBy: { unitsInPack: "asc" } } },
  });
  if (!item) throw new ApiError(404, "NOT_FOUND", "We could not find that record.");
  res.json({ item });
}

export async function update(req: Request, res: Response): Promise<void> {
  const user = req.user!;
  const id = typeof req.params.id === "string" ? req.params.id : "";
  if (!id) throw new ApiError(400, "VALIDATION_ERROR", "Item ID is required.");
  const body = updateMedicineSchema.parse(req.body);
  const existing = await prisma.medicine.findFirst({ where: { id } });
  if (!existing) throw new ApiError(404, "NOT_FOUND", "We could not find that record.");

  if (body.packSizes) {
    const barcodes = body.packSizes
      .map((pack) => pack.barcode?.trim())
      .filter((barcode): barcode is string => Boolean(barcode));
    if (new Set(barcodes).size !== barcodes.length) {
      throw new ApiError(400, "DUPLICATE_BARCODE", "Duplicate barcode within pack sizes.");
    }
    if (barcodes.length > 0) {
      const conflict = await prisma.medicinePackSize.findFirst({
        where: { barcode: { in: barcodes }, medicineId: { not: id } },
        include: { medicine: true },
      });
      if (conflict) {
        throw new ApiError(
          409,
          "DUPLICATE_BARCODE",
          `Barcode ${conflict.barcode} is already assigned to ${conflict.medicine.name}.`
        );
      }
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    if (body.packSizes) {
      await tx.medicinePackSize.deleteMany({ where: { medicineId: id } });
      await tx.medicinePackSize.createMany({
        data: body.packSizes.map((pack) => ({
          medicineId: id,
          packName: pack.packName,
          unitsInPack: pack.unitsInPack,
          barcode: pack.barcode?.trim() || null,
          defaultCostPerPack: pack.defaultCostPerPack ?? 0,
        })),
      });
    }
    return tx.medicine.update({
      where: { id },
      data: {
        name: body.name ?? existing.name,
        genericName:
          body.genericName !== undefined
            ? body.genericName?.trim() || null
            : existing.genericName,
        manufacturer:
          body.manufacturer !== undefined
            ? body.manufacturer?.trim() || null
            : existing.manufacturer,
        form: body.form ?? existing.form,
        strength: body.strength ?? existing.strength,
        hsnCode:
          body.hsnCode !== undefined ? body.hsnCode?.trim() || null : existing.hsnCode,
        schedule: body.schedule ?? existing.schedule,
        active: body.active ?? existing.active,
      },
      include: { packSizes: { orderBy: { unitsInPack: "asc" } } },
    });
  });
  await writeAuditLog(prisma, {
    userId: user.userId,
    action: body.active === false ? "DISCONTINUE_MEDICINE" : "UPDATE_MEDICINE",
    entityType: "Medicine",
    entityId: updated.id,
    details: { name: updated.name, active: updated.active },
  });
  res.json({ item: updated });
}
