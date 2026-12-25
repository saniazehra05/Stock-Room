import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateImportCosts,
  mapImportRows,
  parseImportExpiry,
  parseImportStockQuantity,
  validateInventoryImportRow,
} from "../src/lib/item-import-mapping";

test("maps the GK item export columns into catalog fields", () => {
  const [row] = mapImportRows([{
    item_nm: "Atorvastatin Tab 20 mg (strip)",
    gen_nm: "Atorvastatin",
    mfr: "AARAVYA PH.",
    barcd: "8901234551973.0",
    pk: "STRIP OF 30",
    sch: "SCH-H",
    cost: "106.33",
  }]);

  assert.equal(row.name, "Atorvastatin Tab 20 mg (strip)");
  assert.equal(row.genericName, "Atorvastatin");
  assert.equal(row.manufacturer, "AARAVYA PH.");
  assert.equal(row.barcode, "8901234551973");
  assert.equal(row.packName, "STRIP OF 30");
  assert.equal(row.unitsInPack, 30);
  assert.equal(row.scheduleRaw, "SCH-H");
  assert.equal(row.costRaw, "106.33");
  assert.equal(row.costIsPerPack, true);
  assert.equal(row.form, "Unspecified");
  assert.equal(row.strength, "Unspecified");
  assert.deepEqual(calculateImportCosts(row.costRaw, row.unitsInPack, row.costIsPerPack), {
    unitCost: 106.33 / 30,
    defaultCostPerPack: 106.33,
  });
});

test("omits the repeated placeholder barcode and uses one unit when pack count is unknown", () => {
  const [row] = mapImportRows([{
    item_nm: "Cough syrup",
    barcd: "8901230000000.0",
    pk: "BOTTLE",
  }]);

  assert.equal(row.barcode, "");
  assert.equal(row.barcodeWasPlaceholder, true);
  assert.equal(row.unitsInPack, 1);
});

test("keeps the existing generic import aliases and defaults", () => {
  const [row] = mapImportRows([{
    medicine: "Legacy item",
    pack: "Strip of 10",
    barcode: "12345",
  }]);

  assert.equal(row.name, "Legacy item");
  assert.equal(row.form, "Tablet");
  assert.equal(row.unitsInPack, 10);
  assert.equal(row.barcode, "12345");
});

test("maps opening stock, expiry, supplier, and the original spreadsheet row number", () => {
  const [row] = mapImportRows([{
    __rowNumber: "27",
    item_nm: "Opening stock item",
    exp: "30-09-2028",
    supp: "Supplier A",
    qty_wh: "12",
    qty_s01: "0",
    qty_s02: "5",
    qty_s03: "0",
    qty_s04: "0",
    qty_s05: "0",
    qty_s06: "0",
  }]);

  assert.equal(row.rowNumber, 27);
  assert.equal(row.expiryRaw, "30-09-2028");
  assert.equal(row.supplierRaw, "Supplier A");
  assert.deepEqual(row.inventoryQuantities, {
    qty_wh: "12",
    qty_s01: "0",
    qty_s02: "5",
    qty_s03: "0",
    qty_s04: "0",
    qty_s05: "0",
    qty_s06: "0",
  });
});

test("parses only nonnegative whole-unit quantities within the database range", () => {
  assert.deepEqual(parseImportStockQuantity("0"), { quantity: 0, error: null });
  assert.deepEqual(parseImportStockQuantity("12"), { quantity: 12, error: null });
  assert.match(parseImportStockQuantity("-1").error ?? "", /negative/);
  assert.match(parseImportStockQuantity("0.5").error ?? "", /fractional/);
  assert.match(parseImportStockQuantity("").error ?? "", /blank/);
  assert.match(parseImportStockQuantity("2147483648").error ?? "", /limit/);
});

test("parses full dates and month/year expiry values without accepting invalid dates", () => {
  assert.equal(parseImportExpiry("30-09-2028")?.toISOString(), "2028-09-30T00:00:00.000Z");
  assert.equal(parseImportExpiry("2028-09-30")?.toISOString(), "2028-09-30T00:00:00.000Z");
  assert.equal(parseImportExpiry("09/2028")?.toISOString(), "2028-09-30T00:00:00.000Z");
  assert.equal(parseImportExpiry("Sep-2028")?.toISOString(), "2028-09-30T00:00:00.000Z");
  assert.equal(parseImportExpiry("31-02-2028"), null);
});

test("holds the entire inventory row when any quantity is invalid or its stock is expired", () => {
  const [fractionalRow] = mapImportRows([{
    item_nm: "Fractional item",
    exp: "30-09-2028",
    qty_wh: "4",
    qty_s01: "0.5",
    qty_s02: "0",
    qty_s03: "0",
    qty_s04: "0",
    qty_s05: "0",
    qty_s06: "0",
  }]);
  const fractionalReasons = validateInventoryImportRow(fractionalRow, {
    today: new Date("2026-01-01T00:00:00.000Z"),
  });
  assert.ok(fractionalReasons.some((reason) => reason.includes("fractional")));

  const [expiredRow] = mapImportRows([{
    item_nm: "Expired item",
    exp: "30-09-2025",
    qty_wh: "4",
    qty_s01: "0",
    qty_s02: "0",
    qty_s03: "0",
    qty_s04: "0",
    qty_s05: "0",
    qty_s06: "0",
  }]);
  const expiredReasons = validateInventoryImportRow(expiredRow, {
    today: new Date("2026-01-01T00:00:00.000Z"),
  });
  assert.ok(expiredReasons.some((reason) => reason.includes("in the past")));
});

test("holds every duplicate medicine-name row but allows a zero-stock catalog row without expiry", () => {
  const [duplicateRow] = mapImportRows([{
    item_nm: "Duplicate item",
    barcd: "12345",
    qty_wh: "0",
    qty_s01: "0",
    qty_s02: "0",
    qty_s03: "0",
    qty_s04: "0",
    qty_s05: "0",
    qty_s06: "0",
  }]);
  const duplicateReasons = validateInventoryImportRow(duplicateRow, {
    duplicateName: true,
    duplicateBarcode: true,
  });
  assert.ok(duplicateReasons.some((reason) => reason.includes("Duplicate medicine name")));
  assert.ok(duplicateReasons.some((reason) => reason.includes("Duplicate barcode")));

  const [zeroStockRow] = mapImportRows([{
    item_nm: "Catalog-only item",
    qty_wh: "0",
    qty_s01: "0",
    qty_s02: "0",
    qty_s03: "0",
    qty_s04: "0",
    qty_s05: "0",
    qty_s06: "0",
  }]);
  assert.deepEqual(validateInventoryImportRow(zeroStockRow), []);
});
