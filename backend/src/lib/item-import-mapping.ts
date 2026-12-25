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
}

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

export function mapImportRows(records: Record<string, string>[]): ParsedRow[] {
  return records.map((record, index) => {
    const isLegacyExport = Boolean(record.item_nm);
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
      rowNumber: index + 1,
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
    };
  });
}
