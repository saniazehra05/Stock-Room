import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { ImportJobStatus, ImportRowStatus, Prisma, ScheduleType } from "@prisma/client";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";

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
  if (lower === "h") {
    return { schedule: ScheduleType.H, correctedNote: null, checkNote: null };
  }
  if (lower === "schedule h" || lower === "sch-h" || lower === "sch h") {
    return {
      schedule: ScheduleType.H,
      correctedNote: `${trimmed} → H.`,
      checkNote: null,
    };
  }
  return {
    schedule: ScheduleType.NONE,
    correctedNote: null,
    checkNote: `Unrecognized schedule "${trimmed}". Kept as None.`,
  };
}

function normalizeExpiryText(raw: string): {
  normalized: string | null;
  correctedNote: string | null;
} {
  const s = raw.trim();
  if (!s) return { normalized: null, correctedNote: null };
  const monthNames: Record<string, { num: number; label: string; days: number }> = {
    jan: { num: 1, label: "Jan", days: 31 },
    feb: { num: 2, label: "Feb", days: 28 },
    mar: { num: 3, label: "Mar", days: 31 },
    apr: { num: 4, label: "Apr", days: 30 },
    may: { num: 5, label: "May", days: 31 },
    jun: { num: 6, label: "Jun", days: 30 },
    jul: { num: 7, label: "Jul", days: 31 },
    aug: { num: 8, label: "Aug", days: 31 },
    sep: { num: 9, label: "Sep", days: 30 },
    oct: { num: 10, label: "Oct", days: 31 },
    nov: { num: 11, label: "Nov", days: 30 },
    dec: { num: 12, label: "Dec", days: 31 },
  };

  const m1 = s.match(/^([A-Za-z]{3})-(\d{4})$/);
  if (m1) {
    const info = monthNames[m1[1].toLowerCase()];
    if (info) {
      const target = `${info.days} ${info.label} ${m1[2]}`;
      return { normalized: target, correctedNote: `${s} → ${target}.` };
    }
  }

  const m2 = s.match(/^(\d{2})\/(\d{2})$/);
  if (m2) {
    const monthIdx = Number(m2[1]);
    const info = Object.values(monthNames).find((v) => v.num === monthIdx);
    if (info) {
      const target = `${info.days} ${info.label} 20${m2[2]}`;
      return { normalized: target, correctedNote: `${s} → ${target}.` };
    }
  }

  return { normalized: s, correctedNote: null };
}

function parseCsvText(text: string): Record<string, string>[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const splitLine = (line: string) => {
    const out: string[] = [];
    let cur = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === "," && !inQuotes) {
        out.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };
  const headers = splitLine(lines[0]).map((h) => h.toLowerCase());
  return lines.slice(1).map((line) => {
    const cols = splitLine(line);
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = cols[idx] ?? "";
    });
    return obj;
  });
}

async function parseFileToRows(file: File): Promise<ParsedRow[]> {
  const name = file.name.toLowerCase();
  const buffer = Buffer.from(await file.arrayBuffer());
  let rawObjects: Record<string, string>[] = [];

  if (name.endsWith(".csv")) {
    rawObjects = parseCsvText(buffer.toString("utf-8"));
  } else if (name.endsWith(".xlsx")) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    const ws = wb.worksheets[0];
    if (!ws) return [];
    const headers: string[] = [];
    ws.getRow(1).eachCell((cell, colNumber) => {
      headers[colNumber - 1] = String(cell.value ?? "").trim().toLowerCase();
    });
    ws.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const obj: Record<string, string> = {};
      headers.forEach((h, idx) => {
        const val = row.getCell(idx + 1).value;
        obj[h] = val === null || val === undefined ? "" : String(val).trim();
      });
      if (Object.values(obj).some((v) => v !== "")) {
        rawObjects.push(obj);
      }
    });
  } else {
    throw new Error("UNSUPPORTED_FILE");
  }

  return rawObjects.map((r, idx) => ({
    rowNumber: idx + 1,
    name: r["medicine"] || r["name"] || r["item"] || "",
    genericName: r["generic"] || r["generic name"] || r["generic_name"] || "",
    form: r["form"] || "Tablet",
    strength: r["strength"] || "",
    packName: r["pack"] || r["pack name"] || r["pack_name"] || "Strip of 10",
    unitsInPack: Number(r["units"] || r["units in pack"] || r["units_in_pack"] || 10) || 10,
    barcode: r["barcode"] || "",
    scheduleRaw: r["schedule"] || "",
    expiryRaw: r["expiry"] || r["expiry date"] || "",
    costRaw: r["cost"] || r["unit cost"] || "",
    supplierRaw: r["supplier"] || "",
  }));
}

export async function GET() {
  try {
    await requireApiUser({ permission: "import:manage" });
    const jobs = await prisma.importJob.findMany({
      include: {
        uploadedBy: { select: { fullName: true } },
        rows: { orderBy: { rowNumber: "asc" }, take: 50 },
      },
      orderBy: { createdAt: "desc" },
      take: 10,
    });
    return NextResponse.json({ jobs });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const admin = await requireApiUser({ permission: "import:manage" });
    const contentType = req.headers.get("content-type") || "";

    // Commit an already-checked ImportJob
    if (contentType.includes("application/json")) {
      const body = (await req.json()) as { action?: string; jobId?: string };
      if (body.action !== "COMMIT" || !body.jobId) {
        return NextResponse.json(
          { error: { code: "VALIDATION_ERROR", message: "Import job ID is required." } },
          { status: 400 }
        );
      }

      const job = await prisma.importJob.findUnique({
        where: { id: body.jobId },
        include: { rows: true },
      });
      if (!job) {
        return NextResponse.json(
          { error: { code: "NOT_FOUND", message: "Import job not found." } },
          { status: 404 }
        );
      }
      if (job.status === ImportJobStatus.COMMITTED) {
        return NextResponse.json({ job, deduplicated: true });
      }

      let createdCount = 0;
      let skippedDuplicates = 0;

      for (const row of job.rows) {
        if (row.status === ImportRowStatus.REJECTED) continue;
        const data = row.rawData as unknown as ParsedRow;

        const existing = await prisma.medicine.findFirst({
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
          skippedDuplicates++;
          continue;
        }

        const sched = normalizeSchedule(data.scheduleRaw);
        const unitCost = Number(data.costRaw) || 0;

        await prisma.medicine.create({
          data: {
            name: data.name,
            genericName: data.genericName || null,
            form: data.form || "Tablet",
            strength: data.strength || "Standard",
            schedule: sched.schedule,
            unitCost,
            packSizes: {
              create: [
                {
                  packName: data.packName || "Strip of 10",
                  unitsInPack: data.unitsInPack || 10,
                  barcode: data.barcode || null,
                  defaultCostPerPack: unitCost * (data.unitsInPack || 10),
                },
              ],
            },
          },
        });
        createdCount++;
      }

      const updated = await prisma.importJob.update({
        where: { id: job.id },
        data: { status: ImportJobStatus.COMMITTED },
        include: { rows: { orderBy: { rowNumber: "asc" } } },
      });

      await writeAuditLog(prisma, {
        userId: admin.userId,
        action: "COMMIT_ITEM_IMPORT",
        entityType: "ImportJob",
        entityId: job.id,
        details: {
          filename: job.filename,
          createdCount,
          skippedDuplicates,
        },
      });

      return NextResponse.json({ job: updated, createdCount, skippedDuplicates });
    }

    // Check uploaded CSV/XLSX file
    const formData = await req.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: { code: "FILE_REQUIRED", message: "Choose a .xlsx or .csv file to check." } },
        { status: 400 }
      );
    }

    let parsedRows: ParsedRow[];
    try {
      parsedRows = await parseFileToRows(file);
    } catch {
      return NextResponse.json(
        { error: { code: "INVALID_FILE", message: "Only .xlsx and .csv files are supported." } },
        { status: 400 }
      );
    }

    if (parsedRows.length === 0) {
      return NextResponse.json(
        { error: { code: "EMPTY_FILE", message: "No data rows found in the uploaded file." } },
        { status: 400 }
      );
    }

    const existingMeds = await prisma.medicine.findMany({
      include: { packSizes: true },
    });
    const existingNames = new Set(existingMeds.map((m) => m.name.toLowerCase()));
    const existingBarcodes = new Set(
      existingMeds.flatMap((m) =>
        m.packSizes.map((p) => p.barcode).filter((b): b is string => Boolean(b))
      )
    );
    const seenInFile = new Set<string>();

    let loadedAsIs = 0;
    let loadedWithCorrection = 0;
    let rejectedRows = 0;

    const evaluatedRows = parsedRows.map((row) => {
      if (!row.name.trim()) {
        rejectedRows++;
        return {
          rowNumber: row.rowNumber,
          rawData: row as unknown as Prisma.InputJsonValue,
          medicineName: "(blank)",
          status: ImportRowStatus.REJECTED,
          proposedCorrection: null,
          checkNote: null,
          rejectionReason: "Medicine name is missing.",
        };
      }

      const nameKey = row.name.trim().toLowerCase();
      if (seenInFile.has(nameKey) || existingNames.has(nameKey)) {
        rejectedRows++;
        return {
          rowNumber: row.rowNumber,
          rawData: row as unknown as Prisma.InputJsonValue,
          medicineName: row.name,
          status: ImportRowStatus.REJECTED,
          proposedCorrection: null,
          checkNote: null,
          rejectionReason: existingNames.has(nameKey)
            ? "Already exists in StockRoom (duplicate skipped)."
            : "Duplicate medicine name within uploaded file.",
        };
      }
      if (row.barcode && existingBarcodes.has(row.barcode.trim())) {
        rejectedRows++;
        return {
          rowNumber: row.rowNumber,
          rawData: row as unknown as Prisma.InputJsonValue,
          medicineName: row.name,
          status: ImportRowStatus.REJECTED,
          proposedCorrection: null,
          checkNote: null,
          rejectionReason: `Duplicate barcode (${row.barcode}).`,
        };
      }

      seenInFile.add(nameKey);

      const sched = normalizeSchedule(row.scheduleRaw);
      const exp = normalizeExpiryText(row.expiryRaw);
      const corrections = [sched.correctedNote, exp.correctedNote].filter(Boolean);
      const notes: string[] = [];
      if (!row.costRaw.trim()) notes.push("Cost is blank.");
      if (!row.genericName.trim()) notes.push("Generic name is blank.");
      if (sched.checkNote) notes.push(sched.checkNote);

      if (corrections.length > 0 || notes.length > 0) {
        loadedWithCorrection++;
        return {
          rowNumber: row.rowNumber,
          rawData: row as unknown as Prisma.InputJsonValue,
          medicineName: row.name,
          status: ImportRowStatus.CORRECTED,
          proposedCorrection: corrections.join(" ") || "Needs review",
          checkNote: notes.join(" ") || null,
          rejectionReason: null,
        };
      }

      loadedAsIs++;
      return {
        rowNumber: row.rowNumber,
        rawData: row as unknown as Prisma.InputJsonValue,
        medicineName: row.name,
        status: ImportRowStatus.AS_IS,
        proposedCorrection: null,
        checkNote: null,
        rejectionReason: null,
      };
    });

    const job = await prisma.importJob.create({
      data: {
        filename: file.name,
        totalRows: parsedRows.length,
        loadedAsIs,
        loadedWithCorrection,
        rejectedRows,
        status: ImportJobStatus.CHECKED,
        uploadedById: admin.userId,
        rows: {
          create: evaluatedRows,
        },
      },
      include: {
        rows: { orderBy: { rowNumber: "asc" } },
      },
    });

    await writeAuditLog(prisma, {
      userId: admin.userId,
      action: "CHECK_ITEM_IMPORT",
      entityType: "ImportJob",
      entityId: job.id,
      details: {
        filename: file.name,
        totalRows: parsedRows.length,
        loadedAsIs,
        loadedWithCorrection,
        rejectedRows,
      },
    });

    return NextResponse.json({ job });
  } catch (err) {
    return handleApiError(err);
  }
}
