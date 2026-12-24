import ExcelJS from "exceljs";
import {
  ImportJobStatus,
  ImportRowStatus,
  Prisma,
  ScheduleType,
} from "@prisma/client";
import type { Request, Response } from "express";
import { prisma } from "../config/database";
import { ApiError } from "../errors/api-error";
import { writeAuditLog } from "../lib/audit";

interface ParsedRow {
  rowNumber: number;
  name: string;
  genericName: string;
  form: string;
  strength: string;
  packName: string;
  unitsInPack: number;
  barcode: string;
  scheduleRaw: string;
  expiryRaw: string;
  costRaw: string;
  supplierRaw: string;
}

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
  return lines.slice(1).map((line) => {
    const columns = parseLine(line);
    return Object.fromEntries(headers.map((header, index) => [header, columns[index] ?? ""]));
  });
}

function mapRows(records: Record<string, string>[]): ParsedRow[] {
  return records.map((record, index) => ({
    rowNumber: index + 1,
    name: record.medicine || record.name || record.item || "",
    genericName: record.generic || record["generic name"] || record.generic_name || "",
    form: record.form || "Tablet",
    strength: record.strength || "",
    packName: record.pack || record["pack name"] || record.pack_name || "Strip of 10",
    unitsInPack: Number(record.units || record["units in pack"] || record.units_in_pack || 10) || 10,
    barcode: record.barcode || "",
    scheduleRaw: record.schedule || "",
    expiryRaw: record.expiry || record["expiry date"] || "",
    costRaw: record.cost || record["unit cost"] || "",
    supplierRaw: record.supplier || "",
  }));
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

function normalizeExpiry(raw: string): { correctedNote: string | null } {
  const value = raw.trim();
  const monthMatch = value.match(/^([A-Za-z]{3})-(\d{4})$/);
  if (monthMatch) {
    const month = monthMatch[1].toLowerCase();
    const monthDays: Record<string, number> = {
      jan: 31, feb: 28, mar: 31, apr: 30, may: 31, jun: 30,
      jul: 31, aug: 31, sep: 30, oct: 31, nov: 30, dec: 31,
    };
    const days = monthDays[month];
    if (days) return { correctedNote: `${value} → ${days} ${monthMatch[1]} ${monthMatch[2]}.` };
  }
  const shortMatch = value.match(/^(\d{2})\/(\d{2})$/);
  if (shortMatch) {
    const monthIndex = Number(shortMatch[1]);
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    if (monthIndex >= 1 && monthIndex <= 12) {
      const month = months[monthIndex - 1];
      const days = new Date(Date.UTC(Number(`20${shortMatch[2]}`), monthIndex, 0)).getUTCDate();
      return { correctedNote: `${value} → ${days} ${month} 20${shortMatch[2]}.` };
    }
  }
  return { correctedNote: null };
}

async function parseUpload(file: Express.Multer.File): Promise<ParsedRow[]> {
  const extension = file.originalname.toLowerCase().split(".").pop();
  if (extension === "csv") return mapRows(parseCsv(file.buffer.toString("utf8")));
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
      headers[column - 1] = String(cell.value ?? "").trim().toLowerCase();
    });
    const records: Record<string, string>[] = [];
    worksheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const record: Record<string, string> = {};
      headers.forEach((header, index) => {
        const value = row.getCell(index + 1).value;
        record[header] = value === null || value === undefined ? "" : String(value).trim();
      });
      if (Object.values(record).some(Boolean)) records.push(record);
    });
    return mapRows(records);
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(400, "INVALID_FILE", "The spreadsheet could not be read.");
  }
}

export async function list(_req: Request, res: Response): Promise<void> {
  const jobs = await prisma.importJob.findMany({
    include: {
      uploadedBy: { select: { fullName: true } },
      rows: { orderBy: { rowNumber: "asc" }, take: 50 },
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
        return { job, deduplicated: true, createdCount: 0, skippedDuplicates: 0 };
      }
      let createdCount = 0;
      let skippedDuplicates = 0;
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
        const unitCost = Number(data.costRaw) || 0;
        await tx.medicine.create({
          data: {
            name: data.name,
            genericName: data.genericName || null,
            form: data.form || "Tablet",
            strength: data.strength || "Standard",
            schedule,
            unitCost,
            packSizes: {
              create: [{
                packName: data.packName || "Strip of 10",
                unitsInPack: data.unitsInPack || 10,
                barcode: data.barcode || null,
                defaultCostPerPack: unitCost * (data.unitsInPack || 10),
              }],
            },
          },
        });
        createdCount += 1;
      }
      const updatedJob = await tx.importJob.update({
        where: { id: job.id },
        data: { status: ImportJobStatus.COMMITTED },
        include: { rows: { orderBy: { rowNumber: "asc" } } },
      });
      await writeAuditLog(tx, {
        userId: admin.userId,
        action: "COMMIT_ITEM_IMPORT",
        entityType: "ImportJob",
        entityId: job.id,
        details: { filename: job.filename, createdCount, skippedDuplicates },
      });
      return { job: updatedJob, deduplicated: false, createdCount, skippedDuplicates };
    });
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
  const seenNames = new Set<string>();
  const seenBarcodes = new Set<string>();
  let loadedAsIs = 0;
  let loadedWithCorrection = 0;
  let rejectedRows = 0;
  const evaluatedRows = parsedRows.map((row) => {
    const nameKey = row.name.trim().toLowerCase();
    const barcode = row.barcode.trim();
    let rejectionReason: string | null = null;
    if (!nameKey) rejectionReason = "Medicine name is missing.";
    else if (seenNames.has(nameKey)) rejectionReason = "Duplicate medicine name within uploaded file.";
    else if (existingNames.has(nameKey)) rejectionReason = "Already exists in StockRoom (duplicate skipped).";
    else if (barcode && (existingBarcodes.has(barcode) || seenBarcodes.has(barcode))) {
      rejectionReason = `Duplicate barcode (${barcode}).`;
    }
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
    seenNames.add(nameKey);
    if (barcode) seenBarcodes.add(barcode);
    const schedule = normalizeSchedule(row.scheduleRaw);
    const expiry = normalizeExpiry(row.expiryRaw);
    const corrections = [schedule.correctedNote, expiry.correctedNote].filter(Boolean);
    const notes = [
      !row.costRaw.trim() ? "Cost is blank." : null,
      !row.genericName.trim() ? "Generic name is blank." : null,
      schedule.checkNote,
    ].filter((note): note is string => Boolean(note));
    const corrected = corrections.length > 0 || notes.length > 0;
    if (corrected) loadedWithCorrection += 1;
    else loadedAsIs += 1;
    return {
      rowNumber: row.rowNumber,
      rawData: row as unknown as Prisma.InputJsonValue,
      medicineName: row.name,
      status: corrected ? ImportRowStatus.CORRECTED : ImportRowStatus.AS_IS,
      proposedCorrection: corrections.join(" ") || (corrected ? "Needs review" : null),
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
    include: { rows: { orderBy: { rowNumber: "asc" } } },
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
