import type { Request, Response } from "express";
import { ApiError } from "../errors/api-error";
import { createSupplier, listSuppliers, updateSupplier } from "../services/suppliers.service";
import { createSupplierSchema, updateSupplierSchema } from "../validators/suppliers.validator";

export async function list(_req: Request, res: Response): Promise<void> {
  res.json({ suppliers: await listSuppliers() });
}

export async function create(req: Request, res: Response): Promise<void> {
  const supplier = await createSupplier(createSupplierSchema.parse(req.body));
  res.status(201).json({ supplier });
}

export async function update(req: Request, res: Response): Promise<void> {
  const id = typeof req.params.id === "string" ? req.params.id : req.body.id;
  if (typeof id !== "string" || !id.trim()) {
    throw new ApiError(400, "VALIDATION_ERROR", "Supplier ID is required.");
  }
  const supplier = await updateSupplier(updateSupplierSchema.parse({ ...req.body, id }));
  res.json({ supplier });
}
