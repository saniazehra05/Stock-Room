export interface ParsedRow {
  rowNumber: number;
  name: string;
  genericName: string;
  manufacturer: string;
  form: string;
  strength: string;
  packName: string;
  unitsInPack: number;
  barcode: string;
  barcodeWasPlaceholder: boolean;
  scheduleRaw: string;
  costRaw: string;
  costIsPerPack: boolean;
  expiryRaw: string;
  supplierRaw: string;
  inventoryQuantities: Record<string, string> | null;
}

export const IMPORT_STOCK_SITES = {
  qty_wh: "Satpur warehouse",
  qty_s01: "College Road",
  qty_s02: "Nashik Road",
  qty_s03: "Store 3",
  qty_s04: "Store 4",
  qty_s05: "Store 5",
  qty_s06: "Store 6",
} as const;

export type ParsedStockQuantity =
  | { quantity: number; error: null }
  | { quantity: null; error: string };

function packUnits(packName: string, explicitUnits: string): number {
  const explicit = Number(explicitUnits);
  if (Number.isInteger(explicit) && explicit > 0) return explicit;

  const pack = packName.trim();
  const strip = pack.match(/strip\s+of\s+(\d+)/i);
  if (strip) return Number(strip[1]);

  const count = pack.match(/(?:^|\b)(\d+)\s*(?:tabs?|tablets?|caps?|capsules?|s\b|amps?|ampoules?)/i);
  if (count) return Number(count[1]);

  const volumePack = pack.match(/^(\d+)\s*[x×]\s*\d+(?:\.\d+)?\s*(?:ml|g|mg)\b/i);
  if (volumePack) return Number(volumePack[1]);

  const multiplier = pack.match(/^\s*\d+\s*[x×]\s*(\d+)\s*$/i);
  if (multiplier) return Number(multiplier[1]);

  return 1;
}

function normalizeBarcode(raw: string): { value: string; wasPlaceholder: boolean } {
  const value = raw.trim().replace(/^(\d+)\.0+$/, "$1");
  if (value === "8901230000000") return { value: "", wasPlaceholder: true };
  return { value, wasPlaceholder: false };
}

export function calculateImportCosts(
  costRaw: string,
  unitsInPack: number,
  costIsPerPack: boolean
): { unitCost: number; defaultCostPerPack: number } {
  const cost = Number(costRaw) || 0;
  const units = unitsInPack || 1;
  return {
    unitCost: costIsPerPack ? cost / units : cost,
    defaultCostPerPack: costIsPerPack ? cost : cost * units,
  };
}

export function parseImportStockQuantity(raw: string): ParsedStockQuantity {
  const value = raw.trim();
  if (!value) return { quantity: null, error: "quantity is blank" };

  const quantity = Number(value);
  if (!Number.isFinite(quantity)) {
    return { quantity: null, error: `quantity "${value}" is not numeric` };
  }
  if (quantity < 0) {
    return { quantity: null, error: `quantity ${value} is negative` };
  }
  if (!Number.isInteger(quantity)) {
    return { quantity: null, error: `quantity ${value} is fractional` };
  }
  if (!Number.isSafeInteger(quantity) || quantity > 2_147_483_647) {
    return { quantity: null, error: `quantity ${value} exceeds the supported limit` };
  }
  return { quantity, error: null };
}

export function parseImportExpiry(raw: string): Date | null {
  const value = raw.trim();
  if (!value) return null;

  let year: number;
  let month: number;
  let day: number;
  const isoDate = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoDate) {
    year = Number(isoDate[1]);
    month = Number(isoDate[2]);
    day = Number(isoDate[3]);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day
      ? date
      : null;
  }

  let match = value.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (match) {
    day = Number(match[1]);
    month = Number(match[2]);
    year = Number(match[3]);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day
      ? date
      : null;
  }

  match = value.match(/^(\d{1,2})[-/.](\d{4})$/);
  if (match) {
    month = Number(match[1]);
    year = Number(match[2]);
  } else {
    match = value.match(/^(\d{1,2})[-/.](\d{2})$/);
    if (match) {
      month = Number(match[1]);
      year = 2000 + Number(match[2]);
    } else {
      match = value.match(/^([A-Za-z]{3,})[-\s](\d{4})$/);
      if (!match) return null;
      const monthName = match[1].slice(0, 3).toLowerCase();
      month = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(monthName) + 1;
      year = Number(match[2]);
    }
  }

  if (month < 1 || month > 12 || year < 2000 || year > 9999) return null;
  return new Date(Date.UTC(year, month, 0));
}

export function validateInventoryImportRow(
  row: ParsedRow,
  options: {
    duplicateName?: boolean;
    existingName?: boolean;
    duplicateBarcode?: boolean;
    existingBarcode?: boolean;
    today?: Date;
  } = {}
): string[] {
  const reasons: string[] = [];
  const nameKey = row.name.trim().toLowerCase();
  const barcode = row.barcode.trim();
  if (!nameKey) reasons.push("Medicine name is missing.");
  if (nameKey && options.duplicateName) {
    reasons.push("Duplicate medicine name in workbook; all matching rows are held for review.");
  } else if (nameKey && options.existingName) {
    reasons.push("Medicine name already exists in StockRoom; held to avoid mixing with current stock.");
  }
  if (barcode && options.duplicateBarcode) {
    reasons.push(`Duplicate barcode (${barcode}) in workbook; matching rows are held for review.`);
  } else if (barcode && options.existingBarcode) {
    reasons.push(`Duplicate barcode (${barcode}).`);
  }

  let hasPositiveStock = false;
  for (const [siteColumn, siteName] of Object.entries(IMPORT_STOCK_SITES) as [
    keyof typeof IMPORT_STOCK_SITES,
    string,
  ][]) {
    const parsedQuantity = parseImportStockQuantity(row.inventoryQuantities?.[siteColumn] ?? "");
    if (parsedQuantity.error) {
      reasons.push(`${siteName}: ${parsedQuantity.error}.`);
    } else if (parsedQuantity.quantity !== null && parsedQuantity.quantity > 0) {
      hasPositiveStock = true;
    }
  }

  if (hasPositiveStock) {
    const expiryDate = parseImportExpiry(row.expiryRaw);
    if (!expiryDate) {
      reasons.push(`Expiry "${row.expiryRaw || "(blank)"}" is missing or invalid.`);
    } else {
      const today = options.today ?? new Date();
      const todayUtc = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
      if (expiryDate.getTime() < todayUtc) {
        reasons.push(`Expiry ${row.expiryRaw} is in the past; held to prevent expired stock becoming available.`);
      }
    }
  }

  return reasons;
}

export function mapImportRows(records: Record<string, string>[]): ParsedRow[] {
  return records.map((record, index) => {
    const isLegacyExport = Boolean(record.item_nm);
    const inventoryColumns = Object.keys(IMPORT_STOCK_SITES).filter((column) =>
      Object.prototype.hasOwnProperty.call(record, column)
    );
    const rawBarcode = record.barcode || record.barcd || "";
    const barcode = normalizeBarcode(rawBarcode);
    const packName =
      record.pack ||
      record.pk ||
      record["pack name"] ||
      record.pack_name ||
      (isLegacyExport ? "Unspecified" : "Strip of 10");
    const costRaw = record.cost || record["unit cost"] || "";

    return {
      rowNumber: Number(record.__rowNumber) || index + 2,
      name: record.medicine || record.name || record.item || record.item_nm || "",
      genericName:
        record.generic || record["generic name"] || record.generic_name || record.gen_nm || "",
      manufacturer: record.manufacturer || record.mfr || "",
      form: record.form || (isLegacyExport ? "Unspecified" : "Tablet"),
      strength: record.strength || (isLegacyExport ? "Unspecified" : ""),
      packName,
      unitsInPack: packUnits(
        packName,
        record.units ||
          record["units in pack"] ||
          record.units_in_pack ||
          (isLegacyExport ? "" : "10")
      ),
      barcode: barcode.value,
      barcodeWasPlaceholder: barcode.wasPlaceholder,
      scheduleRaw: record.schedule || record.sch || "",
      costRaw,
      costIsPerPack: isLegacyExport && Boolean(record.cost),
      expiryRaw: record.exp || record.expiry || "",
      supplierRaw: record.supp || record.supplier || "",
      inventoryQuantities: inventoryColumns.length > 0
        ? Object.fromEntries(inventoryColumns.map((column) => [column, record[column] ?? ""]))
        : null,
    };
  });
}
