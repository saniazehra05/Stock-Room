import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";

export async function GET() {
  try {
    await requireApiUser({ permission: "suppliers:manage" });
    const suppliers = await prisma.supplier.findMany({
      orderBy: { name: "asc" },
    });
    return NextResponse.json({ suppliers });
  } catch (err) {
    return handleApiError(err);
  }
}

const supplierSchema = z.object({
  name: z.string().trim().min(2, "Supplier name is required."),
  address: z.string().trim().min(2, "Address is required."),
  returnWindowDays: z.number().int().min(1).max(365).default(60),
});

export async function POST(req: NextRequest) {
  try {
    const admin = await requireApiUser({ permission: "suppliers:manage" });
    const data = supplierSchema.parse(await req.json());

    const supplier = await prisma.supplier.create({
      data: {
        name: data.name,
        address: data.address,
        returnWindowDays: data.returnWindowDays,
      },
    });

    await writeAuditLog(prisma, {
      userId: admin.userId,
      action: "CREATE_SUPPLIER",
      entityType: "Supplier",
      entityId: supplier.id,
      details: { name: supplier.name, returnWindowDays: supplier.returnWindowDays },
    });

    return NextResponse.json({ supplier }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

const updateSupplierSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(2).optional(),
  address: z.string().trim().min(2).optional(),
  returnWindowDays: z.number().int().min(1).max(365).optional(),
  active: z.boolean().optional(),
});

export async function PATCH(req: NextRequest) {
  try {
    const admin = await requireApiUser({ permission: "suppliers:manage" });
    const data = updateSupplierSchema.parse(await req.json());

    const supplier = await prisma.supplier.update({
      where: { id: data.id },
      data: {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.address !== undefined ? { address: data.address } : {}),
        ...(data.returnWindowDays !== undefined
          ? { returnWindowDays: data.returnWindowDays }
          : {}),
        ...(data.active !== undefined ? { active: data.active } : {}),
      },
    });

    await writeAuditLog(prisma, {
      userId: admin.userId,
      action: "UPDATE_SUPPLIER",
      entityType: "Supplier",
      entityId: supplier.id,
      details: { name: supplier.name, returnWindowDays: supplier.returnWindowDays },
    });

    return NextResponse.json({ supplier });
  } catch (err) {
    return handleApiError(err);
  }
}
