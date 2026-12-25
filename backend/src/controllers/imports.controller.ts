import ExcelJS from "exceljs";
import {
  ImportJobStatus,
  ImportRowStatus,
  MovementType,
  Prisma,
  ScheduleType,
} from "@prisma/client";
import type { Request, Response } from "express";
import { prisma, type PrismaTransactionClient } from "../config/database";
import { ApiError } from "../errors/api-error";
import { writeAuditLog } from "../lib/audit";
import {
  calculateImportCosts,
  IMPORT_STOCK_SITES,
  mapImportRows,
  parseImportExpiry,
  parseImportStockQuantity,
  type ParsedRow,
  validateInventoryImportRow,
} from "../lib/item-import-mapping";

function parseCsv(text: string): Record<string, string>[] {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.length < 2) return [];
  const parseLine = (line: string): string[] => {
    const values: string[] = [];
    let value = "";
    let quoted = false;
    for (let index = 0; index < line.length; index += 1) {
      const character = line[index];
      if (character === '"') {
        if (quoted && line[index + 1] === '"') {
          value += '"';
          index += 1;
        } else {
          quoted = !quoted;
        }
      } else if (character === "," && !quoted) {
        values.push(value.trim());
        value = "";
      } else {
        value += character;
      }
    }
    if (quoted) throw new ApiError(400, "INVALID_FILE", "The CSV file contains an unterminated quoted field.");
    values.push(value.trim());
    return values;
  };
  const headers = parseLine(lines[0]).map((header) => header.toLowerCase());
  return lines.slice(1).map((line, index) => {
    const columns = parseLine(line);
    return {
      ...Object.fromEntries(headers.map((header, columnIndex) => [header, columns[columnIndex] ?? ""])),
      __rowNumber: String(index + 2),
    };
  });
}

function excelCellText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "object") {
    const cellValue = value as { result?: unknown; text?: unknown; richText?: { text?: string }[] };
    if (cellValue.result !== undefined) return excelCellText(cellValue.result);
    if (typeof cellValue.text === "string") return cellValue.text.trim();
    if (Array.isArray(cellValue.richText)) {
      return cellValue.richText.map((part) => part.text ?? "").join("").trim();
    }
    return "";
  }
  return String(value).trim();
}

function importRowSelect() {
  return {
    id: true,
    rowNumber: true,
    medicineName: true,
    status: true,
    proposedCorrection: true,
    checkNote: true,
    rejectionReason: true,
  } as const;
}

type ImportSiteQuantity = {
  siteColumn: keyof typeof IMPORT_STOCK_SITES;
  siteName: string;
  quantity: number | null;
  error: string | null;
};

function inventoryRowQuantities(row: ParsedRow): ImportSiteQuantity[] {
  const rawQuantities = row.inventoryQuantities;
  if (!rawQuantities) return [];
  return (Object.entries(IMPORT_STOCK_SITES) as [
    keyof typeof IMPORT_STOCK_SITES,
    string,
  ][]).map(([siteColumn, siteName]) => ({
    siteColumn,
    siteName,
    ...parseImportStockQuantity(rawQuantities[siteColumn] ?? ""),
  }));
}

function requiredMapValue<T>(map: Map<string, T>, key: string, label: string): T {
  const value = map.get(key);
  if (value === undefined) {
    throw new ApiError(500, "IMPORT_INVARIANT", `Unable to resolve ${label} for ${key}.`);
  }
  return value;
}

async function commitInventoryRows(
  tx: PrismaTransactionClient,
  rows: Array<{ rowNumber: number; rawData: Prisma.JsonValue }>,
  params: { jobId: string; filename: string; userId: string }
): Promise<{ createdCount: number; createdBatchCount: number; createdBalanceCount: number }> {
  if (rows.length === 0) {
    return { createdCount: 0, createdBatchCount: 0, createdBalanceCount: 0 };
  }
  const parsedRows = rows.map((row) => ({
    rowNumber: row.rowNumber,
    data: row.rawData as unknown as ParsedRow,
  }));
  const names = parsedRows.map(({ data }) => data.name);
  const currentMedicines = await tx.medicine.findMany({
    where: { name: { in: names } },
    select: { name: true },
  });
  if (currentMedicines.length > 0) {
    throw new ApiError(
      409,
      "IMPORT_CONFLICT",
      "Some medicines were added after this file was checked. Check the file again before importing."
    );
  }

  const barcodes = parsedRows.map(({ data }) => data.barcode).filter(Boolean);
  if (barcodes.length > 0) {
    const currentPackSizes = await tx.medicinePackSize.findMany({
      where: { barcode: { in: barcodes } },
      select: { barcode: true },
    });
    if (currentPackSizes.length > 0) {
      throw new ApiError(
        409,
        "IMPORT_CONFLICT",
        "Some barcodes were added after this file was checked. Check the file again before importing."
      );
    }
  }

  const siteRows = await tx.site.findMany({
    where: { active: true },
    select: { id: true, name: true },
  });
  const sitesByName = new Map(siteRows.map((site) => [site.name.toLowerCase(), site.id]));
  const requiredSiteNames = Object.values(IMPORT_STOCK_SITES);
  const missingSites = requiredSiteNames.filter((name) => !sitesByName.has(name.toLowerCase()));
  if (missingSites.length > 0) {
    throw new ApiError(
      409,
      "IMPORT_SITES_MISSING",
      `The following mapped sites are missing or inactive: ${missingSites.join(", ")}.`
    );
  }

  const suppliers = await tx.supplier.findMany({ select: { id: true, name: true } });
  const suppliersByName = new Map(suppliers.map((supplier) => [supplier.name.trim().toLowerCase(), supplier.id]));
  const medicineRows = await tx.medicine.createManyAndReturn({
    data: parsedRows.map(({ data }) => {
      const costs = calculateImportCosts(data.costRaw, data.unitsInPack || 1, data.costIsPerPack);
      return {
        name: data.name,
        genericName: data.genericName || null,
        manufacturer: data.manufacturer || null,
        form: data.form || "Unspecified",
        strength: data.strength || "Standard",
        schedule: normalizeSchedule(data.scheduleRaw).schedule,
        unitCost: costs.unitCost,
      };
    }),
    select: { id: true, name: true },
  });
  const medicineIdsByName = new Map(medicineRows.map((medicine) => [medicine.name.toLowerCase(), medicine.id]));
  await tx.medicinePackSize.createMany({
    data: parsedRows.map(({ data }) => {
      const costs = calculateImportCosts(data.costRaw, data.unitsInPack || 1, data.costIsPerPack);
      return {
        medicineId: requiredMapValue(medicineIdsByName, data.name.toLowerCase(), "medicine"),
        packName: data.packName || "Strip of 10",
        unitsInPack: data.unitsInPack || 1,
        barcode: data.barcode || null,
        defaultCostPerPack: costs.defaultCostPerPack,
      };
    }),
  });

  const stockRows = parsedRows
    .map(({ rowNumber, data }) => {
      if (!data.inventoryQuantities) {
        throw new ApiError(
          409,
          "IMPORT_DATA_CHANGED",
          `Inventory quantities for ${data.name} (workbook row ${rowNumber}) are missing. Check the file again.`
        );
      }
      const quantities = inventoryRowQuantities(data);
      const validQuantities = quantities.map((item) => {
        if (item.quantity === null) {
          throw new ApiError(
            409,
            "IMPORT_DATA_CHANGED",
            `Quantities for ${data.name} (workbook row ${rowNumber}) are no longer valid. Check the file again.`
          );
        }
        return { siteName: item.siteName, quantity: item.quantity };
      });
      const totalQuantity = validQuantities.reduce((total, item) => total + item.quantity, 0);
      if (totalQuantity === 0) return null;
      const expiryDate = parseImportExpiry(data.expiryRaw);
      if (!expiryDate) {
        throw new ApiError(
          409,
          "IMPORT_DATA_CHANGED",
          `Expiry date for ${data.name} (workbook row ${rowNumber}) is no longer valid. Check the file again.`
        );
      }
      const today = new Date();
      today.setUTCHours(0, 0, 0, 0);
      if (expiryDate < today) {
        throw new ApiError(
          409,
          "IMPORT_DATA_CHANGED",
          `Expiry date for ${data.name} (workbook row ${rowNumber}) has passed. Check the file again.`
        );
      }
      const costs = calculateImportCosts(data.costRaw, data.unitsInPack || 1, data.costIsPerPack);
      return {
        rowNumber,
        data,
        medicineId: requiredMapValue(medicineIdsByName, data.name.toLowerCase(), "medicine"),
        batchNumber: `OPEN-19NOV-${rowNumber}`,
        expiryDate,
        costPerUnit: costs.unitCost,
        supplierId: data.supplierRaw
          ? suppliersByName.get(data.supplierRaw.trim().toLowerCase()) ?? null
          : null,
        quantities: validQuantities,
      };
    })
    .filter((row): row is NonNullable<typeof row> => row !== null);
  const batchRows = stockRows.length > 0
    ? await tx.batch.createManyAndReturn({
      data: stockRows.map((row) => ({
        medicineId: row.medicineId,
        supplierId: row.supplierId,
        batchNumber: row.batchNumber,
        expiryDate: row.expiryDate,
        costPerUnit: row.costPerUnit,
      })),
      select: { id: true, medicineId: true },
    })
    : [];
  const batchIdsByMedicineId = new Map(batchRows.map((batch) => [batch.medicineId, batch.id]));
  const medicineIdsByBatchId = new Map(batchRows.map((batch) => [batch.id, batch.medicineId]));
  const stockRowsByMedicineId = new Map(stockRows.map((row) => [row.medicineId, row]));
  const sourceRowsByBatchId = new Map(
    batchRows.map((batch) => [
      batch.id,
      requiredMapValue(stockRowsByMedicineId, batch.medicineId, "stock row").rowNumber,
    ])
  );
  const batchNumbersByBatchId = new Map(
    batchRows.map((batch) => [
      batch.id,
      requiredMapValue(stockRowsByMedicineId, batch.medicineId, "stock row").batchNumber,
    ])
  );
  const balances = stockRows.flatMap((row) =>
    row.quantities
      .filter((item) => item.quantity > 0)
      .map((item) => ({
        siteId: requiredMapValue(sitesByName, item.siteName.toLowerCase(), "site"),
        batchId: requiredMapValue(batchIdsByMedicineId, row.medicineId, "batch"),
        quantity: item.quantity,
      }))
  );
  if (balances.length > 0) {
    await tx.stockBalance.createMany({
      data: balances.map((balance) => ({ ...balance, inTransitQty: 0, version: 1 })),
    });
    await tx.stockMovement.createMany({
      data: balances.map((balance) => {
        const sourceRow = requiredMapValue(sourceRowsByBatchId, balance.batchId, "source row");
        const batchNumber = requiredMapValue(batchNumbersByBatchId, balance.batchId, "batch number");
        return {
          siteId: balance.siteId,
          medicineId: requiredMapValue(medicineIdsByBatchId, balance.batchId, "batch medicine"),
          batchId: balance.batchId,
          movementType: MovementType.ADJUSTMENT,
          quantityChange: balance.quantity,
          balanceAfter: balance.quantity,
          referenceType: "OPENING_STOCK_IMPORT",
          referenceId: params.jobId,
          referenceNumber: `${params.filename} (row ${sourceRow})`,
          reason: `Opening stock imported from workbook row ${sourceRow}; generated batch ${batchNumber}.`,
          createdById: params.userId,
        };
      }),
    });
  }
  return {
    createdCount: medicineRows.length,
    createdBatchCount: batchRows.length,
    createdBalanceCount: balances.length,
  };
}

function normalizeSchedule(raw: string): {
  schedule: ScheduleType;
  correctedNote: string | null;
  checkNote: string | null;
} {
  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();
  if (!lower || lower === "none" || lower === "-") {
    return { schedule: ScheduleType.NONE, correctedNote: null, checkNote: null };
  }
  if (lower === "h") return { schedule: ScheduleType.H, correctedNote: null, checkNote: null };
  if (["schedule h", "sch-h", "sch h"].includes(lower)) {
    return { schedule: ScheduleType.H, correctedNote: `${trimmed} → H.`, checkNote: null };
  }
  return {
    schedule: ScheduleType.NONE,
    correctedNote: null,
    checkNote: `Unrecognized schedule "${trimmed}". Kept as None.`,
  };
}

async function parseUpload(file: Express.Multer.File): Promise<ParsedRow[]> {
  const extension = file.originalname.toLowerCase().split(".").pop();
  if (extension === "csv") return mapImportRows(parseCsv(file.buffer.toString("utf8")));
  if (extension !== "xlsx") {
    throw new ApiError(400, "INVALID_FILE", "Only .xlsx and .csv files are supported.");
  }
  try {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(file.buffer as unknown as ArrayBuffer);
    const worksheet = workbook.worksheets[0];
    if (!worksheet) return [];
    const headers: string[] = [];
    worksheet.getRow(1).eachCell((cell, column) => {
      headers[column - 1] = excelCellText(cell.value).toLowerCase();
    });
    const records: Record<string, string>[] = [];
    worksheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const record: Record<string, string> = {};
      headers.forEach((header, index) => {
        record[header] = excelCellText(row.getCell(index + 1).value);
      });
      if (Object.values(record).some(Boolean)) {
        record.__rowNumber = String(rowNumber);
        records.push(record);
      }
    });
    return mapImportRows(records);
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(400, "INVALID_FILE", "The spreadsheet could not be read.");
  }
}

export async function list(_req: Request, res: Response): Promise<void> {
  const jobs = await prisma.importJob.findMany({
    include: {
      uploadedBy: { select: { fullName: true } },
      rows: { orderBy: { rowNumber: "asc" }, take: 50, select: importRowSelect() },
    },
    orderBy: { createdAt: "desc" },
    take: 10,
  });
  res.json({ jobs });
}

export async function process(req: Request, res: Response): Promise<void> {
  const admin = req.user!;
  if (req.is("application/json")) {
    const body = req.body as { action?: string; jobId?: string };
    if (body.action !== "COMMIT" || typeof body.jobId !== "string" || !body.jobId.trim()) {
      throw new ApiError(400, "VALIDATION_ERROR", "Import job ID is required.");
    }
    const result = await prisma.$transaction(async (tx) => {
      const job = await tx.importJob.findFirst({
        where: { id: body.jobId },
        include: { rows: true },
      });
      if (!job) throw new ApiError(404, "NOT_FOUND", "Import job not found.");
      if (job.status === ImportJobStatus.COMMITTED) {
        const committedJob = await tx.importJob.findUniqueOrThrow({
          where: { id: job.id },
          include: { rows: { orderBy: { rowNumber: "asc" }, select: importRowSelect() } },
        });
        return {
          job: committedJob,
          deduplicated: true,
          createdCount: 0,
          createdBatchCount: 0,
          createdBalanceCount: 0,
          skippedDuplicates: 0,
        };
      }
      let createdCount = 0;
      let createdBatchCount = 0;
      let createdBalanceCount = 0;
      let skippedDuplicates = 0;
      const isInventoryImport = job.rows.some(
        (row) => Boolean((row.rawData as unknown as ParsedRow).inventoryQuantities)
      );
      if (isInventoryImport) {
        const acceptedRows = job.rows
          .filter((row) => row.status !== ImportRowStatus.REJECTED)
          .map((row) => ({ rowNumber: row.rowNumber, rawData: row.rawData }));
        const counts = await commitInventoryRows(tx, acceptedRows, {
          jobId: job.id,
          filename: job.filename,
          userId: admin.userId,
        });
        createdCount = counts.createdCount;
        createdBatchCount = counts.createdBatchCount;
        createdBalanceCount = counts.createdBalanceCount;
      } else {
        for (const row of job.rows) {
          if (row.status === ImportRowStatus.REJECTED) continue;
          const data = row.rawData as unknown as ParsedRow;
          const existing = await tx.medicine.findFirst({
            where: {
              OR: [
                { name: { equals: data.name, mode: "insensitive" } },
                ...(data.barcode
                  ? [{ packSizes: { some: { barcode: data.barcode } } }]
                  : []),
              ],
            },
          });
          if (existing) {
            skippedDuplicates += 1;
            continue;
          }
          const { schedule } = normalizeSchedule(data.scheduleRaw);
          const unitsInPack = data.unitsInPack || 1;
          const costs = calculateImportCosts(data.costRaw, unitsInPack, data.costIsPerPack);
          await tx.medicine.create({
            data: {
              name: data.name,
              genericName: data.genericName || null,
              manufacturer: data.manufacturer || null,
              form: data.form || "Unspecified",
              strength: data.strength || "Standard",
              schedule,
              unitCost: costs.unitCost,
              packSizes: {
                create: [{
                  packName: data.packName || "Strip of 10",
                  unitsInPack,
                  barcode: data.barcode || null,
                  defaultCostPerPack: costs.defaultCostPerPack,
                }],
              },
            },
          });
          createdCount += 1;
        }
      }
      const updatedJob = await tx.importJob.update({
        where: { id: job.id },
        data: { status: ImportJobStatus.COMMITTED },
        include: { rows: { orderBy: { rowNumber: "asc" }, select: importRowSelect() } },
      });
      await writeAuditLog(tx, {
        userId: admin.userId,
        action: "COMMIT_ITEM_IMPORT",
        entityType: "ImportJob",
        entityId: job.id,
        details: {
          filename: job.filename,
          createdCount,
          createdBatchCount,
          createdBalanceCount,
          skippedDuplicates,
          heldRows: job.rejectedRows,
        },
      });
      return {
        job: updatedJob,
        deduplicated: false,
        createdCount,
        createdBatchCount,
        createdBalanceCount,
        skippedDuplicates,
      };
    }, { maxWait: 10_000, timeout: 120_000 });
    res.json(result);
    return;
  }

  const file = req.file;
  if (!file) throw new ApiError(400, "FILE_REQUIRED", "Choose a .xlsx or .csv file to check.");
  const parsedRows = await parseUpload(file);
  if (parsedRows.length === 0) throw new ApiError(400, "EMPTY_FILE", "No data rows found in the uploaded file.");

  const existingMedicines = await prisma.medicine.findMany({ include: { packSizes: true } });
  const existingNames = new Set(existingMedicines.map((medicine) => medicine.name.toLowerCase()));
  const existingBarcodes = new Set(
    existingMedicines.flatMap((medicine) =>
      medicine.packSizes.map((pack) => pack.barcode).filter((barcode): barcode is string => Boolean(barcode))
    )
  );
  const hasInventoryData = parsedRows.some((row) => row.inventoryQuantities !== null);
  if (hasInventoryData) {
    const providedColumns = new Set(Object.keys(parsedRows[0].inventoryQuantities ?? {}));
    const missingColumns = Object.keys(IMPORT_STOCK_SITES).filter((column) => !providedColumns.has(column));
    if (missingColumns.length > 0) {
      throw new ApiError(
        400,
        "INVALID_FILE",
        `The inventory export is missing quantity columns: ${missingColumns.join(", ")}.`
      );
    }
    const siteRows = await prisma.site.findMany({
      where: { active: true },
      select: { name: true },
    });
    const activeSiteNames = new Set(siteRows.map((site) => site.name.toLowerCase()));
    const missingSites = Object.values(IMPORT_STOCK_SITES).filter(
      (name) => !activeSiteNames.has(name.toLowerCase())
    );
    if (missingSites.length > 0) {
      throw new ApiError(
        409,
        "IMPORT_SITES_MISSING",
        `The following mapped sites are missing or inactive: ${missingSites.join(", ")}.`
      );
    }
  }
  const importSuppliers = hasInventoryData
    ? await prisma.supplier.findMany({ select: { name: true } })
    : [];
  const existingSupplierNames = new Set(importSuppliers.map((supplier) => supplier.name.trim().toLowerCase()));
  const nameCounts = new Map<string, number>();
  const barcodeCounts = new Map<string, number>();
  for (const row of parsedRows) {
    const nameKey = row.name.trim().toLowerCase();
    const barcode = row.barcode.trim();
    if (nameKey) nameCounts.set(nameKey, (nameCounts.get(nameKey) ?? 0) + 1);
    if (barcode) barcodeCounts.set(barcode, (barcodeCounts.get(barcode) ?? 0) + 1);
  }
  const seenNames = new Set<string>();
  const seenBarcodes = new Set<string>();
  let loadedAsIs = 0;
  let loadedWithCorrection = 0;
  let rejectedRows = 0;
  const evaluatedRows = parsedRows.map((row) => {
    const nameKey = row.name.trim().toLowerCase();
    const barcode = row.barcode.trim();
    const quantities = hasInventoryData ? inventoryRowQuantities(row) : [];
    const rejectionReasons = hasInventoryData
      ? validateInventoryImportRow(row, {
        duplicateName: (nameCounts.get(nameKey) ?? 0) > 1,
        existingName: existingNames.has(nameKey),
        duplicateBarcode: (barcodeCounts.get(barcode) ?? 0) > 1,
        existingBarcode: existingBarcodes.has(barcode),
      })
      : [];
    if (!hasInventoryData) {
      if (!nameKey) rejectionReasons.push("Medicine name is missing.");
      else if (seenNames.has(nameKey)) rejectionReasons.push("Duplicate medicine name within uploaded file.");
      else if (existingNames.has(nameKey)) rejectionReasons.push("Already exists in StockRoom (duplicate skipped).");
      if (barcode && (existingBarcodes.has(barcode) || seenBarcodes.has(barcode))) {
        rejectionReasons.push(`Duplicate barcode (${barcode}).`);
      }
    }
    const rejectionReason = rejectionReasons.length > 0 ? rejectionReasons.join(" ") : null;
    if (rejectionReason) {
      rejectedRows += 1;
      return {
        rowNumber: row.rowNumber,
        rawData: row as unknown as Prisma.InputJsonValue,
        medicineName: row.name || "(blank)",
        status: ImportRowStatus.REJECTED,
        proposedCorrection: null,
        checkNote: null,
        rejectionReason,
      };
    }
    const validQuantities = quantities.flatMap((item) =>
      item.quantity === null ? [] : [{ siteName: item.siteName, quantity: item.quantity }]
    );
    seenNames.add(nameKey);
    if (barcode) seenBarcodes.add(barcode);
    const schedule = normalizeSchedule(row.scheduleRaw);
    const corrections = [schedule.correctedNote].filter(Boolean);
    const notes = [
      !row.costRaw.trim() ? "Cost is blank." : null,
      !row.genericName.trim() ? "Generic name is blank." : null,
      row.form === "Unspecified" && row.strength === "Unspecified"
        ? "Form and strength are not in the file; saved as Unspecified."
        : null,
      row.barcodeWasPlaceholder ? "Placeholder barcode omitted." : null,
      schedule.checkNote,
      hasInventoryData
        ? validQuantities.reduce((total, item) => total + item.quantity, 0) > 0
          ? `Opening stock: ${validQuantities.reduce((total, item) => total + item.quantity, 0)} units across ${validQuantities.filter((item) => item.quantity > 0).length} site(s).`
          : "No positive opening quantity; catalog item only."
        : null,
      hasInventoryData && validQuantities.some((item) => item.quantity > 0)
        ? `Generated batch reference OPEN-19NOV-${row.rowNumber}.`
        : null,
      hasInventoryData && row.supplierRaw.trim() && !existingSupplierNames.has(row.supplierRaw.trim().toLowerCase())
        ? `Supplier "${row.supplierRaw}" is not in StockRoom and was not created; the workbook has no supplier address.`
        : null,
    ].filter((note): note is string => Boolean(note));
    const corrected = corrections.length > 0 || notes.length > 0;
    if (corrected) loadedWithCorrection += 1;
    else loadedAsIs += 1;
    return {
      rowNumber: row.rowNumber,
      rawData: row as unknown as Prisma.InputJsonValue,
      medicineName: row.name,
      status: corrected ? ImportRowStatus.CORRECTED : ImportRowStatus.AS_IS,
      proposedCorrection: [
        ...corrections,
        ...(hasInventoryData && validQuantities.some((item) => item.quantity > 0)
          ? [`Generate batch OPEN-19NOV-${row.rowNumber}.`]
          : []),
      ].join(" ") || (corrected ? "Needs review" : null),
      checkNote: notes.join(" ") || null,
      rejectionReason: null,
    };
  });
  const job = await prisma.importJob.create({
    data: {
      filename: file.originalname,
      totalRows: parsedRows.length,
      loadedAsIs,
      loadedWithCorrection,
      rejectedRows,
      status: ImportJobStatus.CHECKED,
      uploadedById: admin.userId,
      rows: { create: evaluatedRows },
    },
    include: { rows: { orderBy: { rowNumber: "asc" }, select: importRowSelect() } },
  });
  await writeAuditLog(prisma, {
    userId: admin.userId,
    action: "CHECK_ITEM_IMPORT",
    entityType: "ImportJob",
    entityId: job.id,
    details: { filename: file.originalname, totalRows: parsedRows.length, loadedAsIs, loadedWithCorrection, rejectedRows },
  });
  res.status(201).json({ job });
}
