const fs = require("node:fs");

const file = process.argv[2];
if (!file) throw new Error("Provide the Prisma schema path.");

const source = fs.readFileSync(file, "utf8");
const uniqueFields = {
  Organization: ["name"],
  User: ["username"],
  Site: ["name", "code"],
  Supplier: ["name"],
  Medicine: ["name"],
  MedicinePackSize: ["barcode"],
  PurchaseOrder: ["orderNumber", "idempotencyKey"],
  GoodsReceipt: ["receiptNumber", "idempotencyKey"],
  StockRequest: ["requestNumber"],
  Transfer: ["transferNumber", "idempotencyKey"],
  StockCount: ["countNumber"],
  StockAdjustment: ["adjustmentNumber", "idempotencyKey"],
  SupplierReturn: ["returnNumber", "idempotencyKey"],
};

const lines = source.split(/\r?\n/);
const models = [];
for (let index = 0; index < lines.length;) {
  const match = lines[index].match(/^model (\w+) \{$/);
  if (!match) {
    index++;
    continue;
  }
  const start = index++;
  while (index < lines.length && lines[index] !== "}") index++;
  models.push({ name: match[1], start, end: index });
  index++;
}

const tenantModels = models
  .map(({ name }) => name)
  .filter((name) => name !== "Organization" && name !== "Role");
const organizationBackrefs = tenantModels.map(
  (name) => `  ${name[0].toLowerCase()}${name.slice(1)} ${name}[]`
);

for (const model of models.reverse()) {
  let body = lines.slice(model.start + 1, model.end);
  const tenantUniqueFields = uniqueFields[model.name] || [];

  body = body.map((line) => {
    const field = line.trim().split(/\s+/)[0];
    if (tenantUniqueFields.includes(field)) line = line.replace(/\s+@unique\b/, "");

    const relation = line.match(/^([ \t]+\w+\s+)(\w+\??)(\s+@relation\()(.*)(\))$/);
    if (!relation || !relation[4].includes("fields:") || !relation[4].includes("references:")) {
      return line;
    }

    const targetModel = relation[2].replace(/\?$/, "");
    if (targetModel === "Role" || targetModel === "Organization") return line;

    const args = relation[4].replace(
      /fields: \[([^\]]+)\], references: \[([^\]]+)\]/,
      (whole, fields, references) => {
        if (fields.includes("organizationId") || references.includes("organizationId")) return whole;
        return `fields: [${fields}, organizationId], references: [${references}, organizationId]`;
      }
    );
    return `${relation[1]}${relation[2]}${relation[3]}${args}${relation[5]}`;
  });

  if (model.name === "Organization") {
    const createdAtIndex = body.findIndex((line) => line.trim().startsWith("createdAt "));
    body.splice(createdAtIndex + 1, 0, "  code      String   @unique", ...organizationBackrefs);
  } else if (tenantModels.includes(model.name)) {
    body.splice(
      1,
      0,
      "  organizationId String",
      "  organization   Organization @relation(fields: [organizationId], references: [id], onDelete: Cascade)"
    );
    body.push("  @@unique([id, organizationId])", "  @@index([organizationId])");
    for (const field of tenantUniqueFields) {
      body.push(`  @@unique([organizationId, ${field}])`);
    }
  }

  lines.splice(model.start, model.end - model.start + 1, `model ${model.name} {`, ...body, "}");
}

fs.writeFileSync(file, lines.join("\n"));
console.log(`Tenant ownership added to ${tenantModels.length} models.`);
