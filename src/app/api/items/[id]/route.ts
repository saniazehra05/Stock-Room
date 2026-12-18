import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ScheduleType } from "@prisma/client";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireApiUser({ permission: "items:view" });
    const { id } = await context.params;
    const item = await prisma.medicine.findUnique({
      where: { id },
      include: { packSizes: { orderBy: { unitsInPack: "asc" } } },
    });
    if (!item) {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "We could not find that record." } },
        { status: 404 }
      );
    }
    return NextResponse.json({ item });
  } catch (err) {
    return handleApiError(err);
  }
}

const packSchema = z.object({
  id: z.string().optional(),
  packName: z.string().trim().min(1),
  unitsInPack: z.number().int().positive(),
  barcode: z.string().trim().nullable().optional(),
  defaultCostPerPack: z.number().nonnegative().optional(),
});

const updateItemSchema = z.object({
  name: z.string().trim().min(1).optional(),
  genericName: z.string().trim().nullable().optional(),
  manufacturer: z.string().trim().nullable().optional(),
  form: z.string().trim().min(1).optional(),
  strength: z.string().trim().min(1).optional(),
  hsnCode: z.string().trim().nullable().optional(),
  schedule: z.nativeEnum(ScheduleType).optional(),
  active: z.boolean().optional(),
  packSizes: z.array(packSchema).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireApiUser({ permission: "items:manage" });
    const { id } = await context.params;
    const data = updateItemSchema.parse(await req.json());

    const existing = await prisma.medicine.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "We could not find that record." } },
        { status: 404 }
      );
    }

    if (data.packSizes) {
      const barcodes = data.packSizes
        .map((p) => p.barcode?.trim())
        .filter((b): b is string => Boolean(b));

      if (new Set(barcodes).size !== barcodes.length) {
        return NextResponse.json(
          { error: { code: "DUPLICATE_BARCODE", message: "Duplicate barcode within pack sizes." } },
          { status: 400 }
        );
      }

      if (barcodes.length > 0) {
        const conflict = await prisma.medicinePackSize.findFirst({
          where: {
            barcode: { in: barcodes },
            medicineId: { not: id },
          },
          include: { medicine: true },
        });
        if (conflict) {
          return NextResponse.json(
            {
              error: {
                code: "DUPLICATE_BARCODE",
                message: `Barcode ${conflict.barcode} is already assigned to ${conflict.medicine.name}.`,
              },
            },
            { status: 409 }
          );
        }
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (data.packSizes) {
        await tx.medicinePackSize.deleteMany({ where: { medicineId: id } });
        await tx.medicinePackSize.createMany({
          data: data.packSizes.map((p) => ({
            medicineId: id,
            packName: p.packName,
            unitsInPack: p.unitsInPack,
            barcode: p.barcode?.trim() || null,
            defaultCostPerPack: p.defaultCostPerPack ?? 0,
          })),
        });
      }

      return tx.medicine.update({
        where: { id },
        data: {
          name: data.name ?? existing.name,
          genericName:
            data.genericName !== undefined
              ? data.genericName?.trim() || null
              : existing.genericName,
          manufacturer:
            data.manufacturer !== undefined
              ? data.manufacturer?.trim() || null
              : existing.manufacturer,
          form: data.form ?? existing.form,
          strength: data.strength ?? existing.strength,
          hsnCode:
            data.hsnCode !== undefined ? data.hsnCode?.trim() || null : existing.hsnCode,
          schedule: data.schedule ?? existing.schedule,
          active: data.active !== undefined ? data.active : existing.active,
        },
        include: { packSizes: { orderBy: { unitsInPack: "asc" } } },
      });
    });

    await writeAuditLog(prisma, {
      userId: user.userId,
      action: data.active === false ? "DISCONTINUE_MEDICINE" : "UPDATE_MEDICINE",
      entityType: "Medicine",
      entityId: updated.id,
      details: { name: updated.name, active: updated.active },
    });

    return NextResponse.json({ item: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
