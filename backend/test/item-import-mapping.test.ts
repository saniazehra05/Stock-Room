import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateImportCosts,
  mapImportRows,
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
