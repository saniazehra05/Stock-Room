import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { MovementType, RoleCode, SiteType } from "@prisma/client";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

test(
  "50 parallel stock entries preserve the balance-to-movement total",
  { skip: !testDatabaseUrl, timeout: 60_000 },
  async () => {
    if (!testDatabaseUrl) {
      throw new Error("TEST_DATABASE_URL is required for the concurrency test.");
    }

    process.env.DATABASE_URL = testDatabaseUrl;
    const [{ basePrisma, prisma }, { runWithOrganization }, { applyStockDelta }] =
      await Promise.all([
        import("../src/config/database"),
        import("../src/lib/tenant-context"),
        import("../src/services/stock.service"),
      ]);

    const role =
      (await basePrisma.role.findUnique({ where: { code: RoleCode.ADMINISTRATOR } })) ??
      (await basePrisma.role.create({
        data: {
          code: RoleCode.ADMINISTRATOR,
          name: "Administrator",
          description: "Test role",
        },
      }));
    const organization = await basePrisma.organization.create({
      data: {
        name: "Concurrency test",
        address: "Test address",
        phone: "0000000000",
        dlNumber: "TEST-DL",
        gstin: "TEST-GSTIN",
        code: `concurrency-${randomUUID()}`,
      },
    });

    try {
      await runWithOrganization(organization.id, async () => {
        const [site, medicine, user] = await Promise.all([
          prisma.site.create({
            data: {
              name: "Concurrency test warehouse",
              code: `CT-${randomUUID().slice(0, 8)}`,
              type: SiteType.WAREHOUSE,
            },
          }),
          prisma.medicine.create({
            data: {
              name: `Concurrency test item ${randomUUID()}`,
              form: "Tablet",
              strength: "1 mg",
            },
          }),
          prisma.user.create({
            data: {
              username: `concurrency-${randomUUID()}`,
              fullName: "Concurrency Test",
              passwordHash: "not-used",
              roleId: role.id,
            },
          }),
        ]);
        const batch = await prisma.batch.create({
          data: {
            medicineId: medicine.id,
            batchNumber: `CT-${randomUUID()}`,
            expiryDate: new Date("2030-01-01T00:00:00.000Z"),
          },
        });

        const applyEntry = (delta: number, entryId: string) =>
          prisma.$transaction(
            (tx) =>
              applyStockDelta(tx, {
                siteId: site.id,
                medicineId: medicine.id,
                batchId: batch.id,
                delta,
                movementType: MovementType.RECEIPT,
                referenceType: "CONCURRENCY_TEST",
                referenceId: entryId,
                createdById: user.id,
              }),
            { maxWait: 30_000, timeout: 30_000 }
          );

        await applyEntry(100, "opening");
        await Promise.all(
          Array.from({ length: 50 }, (_, index) =>
            applyEntry(1, `parallel-${index}`)
          )
        );

        const [balance, movements] = await Promise.all([
          prisma.stockBalance.findUnique({
            where: { siteId_batchId: { siteId: site.id, batchId: batch.id } },
          }),
          prisma.stockMovement.findMany({
            where: { siteId: site.id, batchId: batch.id },
            select: { quantityChange: true },
          }),
        ]);

        assert.ok(balance);
        assert.equal(movements.length, 51);
        assert.equal(
          balance.quantity,
          movements.reduce((total, movement) => total + movement.quantityChange, 0)
        );
        assert.equal(balance.quantity, 150);
      });
    } finally {
      await basePrisma.organization.delete({ where: { id: organization.id } });
      await basePrisma.$disconnect();
    }
  }
);
