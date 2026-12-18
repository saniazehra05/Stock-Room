import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ScheduleType } from "@prisma/client";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";

export async function GET(req: NextRequest) {
  try {
    await requireApiUser({ permission: "items:view" });
    const q = (req.nextUrl.searchParams.get("q") || "").trim();

    const items = await prisma.medicine.findMany({
      where: q
        ? {
            OR: [
              { name: { contains: q, mode: "insensitive" } },
              { genericName: { contains: q, mode: "insensitive" } },
              { packSizes: { some: { barcode: { contains: q, mode: "insensitive" } } } },
            ],
          }
        : undefined,
      include: {
        packSizes: { orderBy: { unitsInPack: "asc" } },
      },
      orderBy: { name: "asc" },
    });

    return NextResponse.json({ items });
  } catch (err) {
    return handleApiError(err);
  }
}

const packSchema = z.object({
  id: z.string().optional(),
  packName: z.string().trim().min(1, "Pack name is required."),
  unitsInPack: z.number().int().positive("Units in pack must be positive."),
  barcode: z.string().trim().nullable().optional(),
  defaultCostPerPack: z.number().nonnegative().optional(),
});

const createItemSchema = z.object({
  name: z.string().trim().min(1, "Medicine name is required."),
  genericName: z.string().trim().nullable().optional(),
  manufacturer: z.string().trim().nullable().optional(),
  form: z.string().trim().min(1, "Form is required."),
  strength: z.string().trim().min(1, "Strength is required."),
  unitLabel: z.string().trim().optional(),
  hsnCode: z.string().trim().nullable().optional(),
  schedule: z.nativeEnum(ScheduleType).default(ScheduleType.NONE),
  unitCost: z.number().nonnegative().default(0),
  packSizes: z.array(packSchema).min(1, "At least one pack size is required."),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireApiUser({ permission: "items:manage" });
    const data = createItemSchema.parse(await req.json());

    // Duplicate barcode check across DB and within payload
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
      const existingBarcode = await prisma.medicinePackSize.findFirst({
        where: { barcode: { in: barcodes } },
        include: { medicine: true },
      });
      if (existingBarcode) {
        return NextResponse.json(
          {
            error: {
              code: "DUPLICATE_BARCODE",
              message: `Barcode ${existingBarcode.barcode} is already assigned to ${existingBarcode.medicine.name}.`,
            },
          },
          { status: 409 }
        );
      }
    }

    const created = await prisma.medicine.create({
      data: {
        name: data.name,
        genericName: data.genericName?.trim() || null,
        manufacturer: data.manufacturer?.trim() || null,
        form: data.form,
        strength: data.strength,
        unitLabel: data.unitLabel || `${data.form.toLowerCase()}s`,
        hsnCode: data.hsnCode?.trim() || null,
        schedule: data.schedule,
        unitCost: data.unitCost,
        packSizes: {
          create: data.packSizes.map((p) => ({
            packName: p.packName,
            unitsInPack: p.unitsInPack,
            barcode: p.barcode?.trim() || null,
            defaultCostPerPack: p.defaultCostPerPack ?? 0,
          })),
        },
      },
      include: { packSizes: true },
    });

    await writeAuditLog(prisma, {
      userId: user.userId,
      action: "CREATE_MEDICINE",
      entityType: "Medicine",
      entityId: created.id,
      details: { name: created.name, schedule: created.schedule },
    });

    return NextResponse.json({ item: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
