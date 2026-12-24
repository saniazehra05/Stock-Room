import "dotenv/config";
import {
  RoleCode,
  SiteType,
  ScheduleType,
  MovementType,
  PurchaseOrderStatus,
  TransferStatus,
  StockCountStatus,
  StockCountItemStatus,
  StockRequestStatus,
} from "@prisma/client";
import bcrypt from "bcryptjs";
import { basePrisma, prisma } from "../src/config/database";
import { runWithOrganization } from "../src/lib/tenant-context";

async function main() {
  const existingOrg = await basePrisma.organization.findUnique({
    where: { code: "greenkettle" },
  });
  if (existingOrg) {
    console.log("[seed] Database already seeded. Skipping duplicate seed.");
    return;
  }

  console.log("[seed] Seeding Greenkettle Pharmacy Group (StockRoom)...");

  const organization = await basePrisma.organization.create({
    data: {
      code: "greenkettle",
      name: "Greenkettle Pharmacy Group",
      address: "Warehouse: Plot 14, MIDC Satpur, Nashik 422007",
      phone: "0253-XXXXXXX",
      dlNumber: "20B / 21B: MH-NSK-XXXXXX",
      gstin: "27XXXXX0000X1ZX",
    },
  });

  await runWithOrganization(organization.id, async () => {
  // 2. Roles
  const roleDefs: { code: RoleCode; name: string; description: string }[] = [
    {
      code: RoleCode.ADMINISTRATOR,
      name: "Administrator",
      description: "System-wide administration, master data, users, sites, and exception approvals.",
    },
    {
      code: RoleCode.WAREHOUSE_MANAGER,
      name: "Warehouse Manager",
      description: "Purchase orders, deliveries, warehouse dispatch, transfers, and expiry returns.",
    },
    {
      code: RoleCode.STORE_MANAGER,
      name: "Store Manager",
      description: "Store stock requests, van arrivals, count approvals, adjustments, and stock cards.",
    },
    {
      code: RoleCode.PHARMACIST,
      name: "Pharmacist",
      description: "Medicine dispensing with FEFO, Schedule H prescriptions, and Schedule H register.",
    },
    {
      code: RoleCode.STORE_STAFF,
      name: "Store Staff",
      description: "Stock lookup, blind rack counting, standard OTC issuing, and stock requests.",
    },
  ];

  const roles: Record<RoleCode, string> = {} as Record<RoleCode, string>;
  for (const r of roleDefs) {
    const created = await prisma.role.create({ data: r });
    roles[r.code] = created.id;
  }

  // 3. Sites & Racks
  const siteDefs = [
    {
      name: "Satpur warehouse",
      code: "WH-SAT",
      type: SiteType.WAREHOUSE,
      is24Hours: false,
      rackCount: 12,
      address: "Plot 14, MIDC Satpur, Nashik 422007",
    },
    {
      name: "College Road",
      code: "ST-CR",
      type: SiteType.STORE,
      is24Hours: false,
      rackCount: 6,
      address: "College Road, Nashik 422005",
    },
    {
      name: "Nashik Road",
      code: "ST-NR",
      type: SiteType.STORE,
      is24Hours: true,
      rackCount: 5,
      address: "Nashik Road Station Road, Nashik 422101",
    },
    {
      name: "Store 3",
      code: "ST-03",
      type: SiteType.STORE,
      is24Hours: false,
      rackCount: 4,
      address: "Gangapur Road, Nashik 422013",
    },
    {
      name: "Store 4",
      code: "ST-04",
      type: SiteType.STORE,
      is24Hours: false,
      rackCount: 4,
      address: "Indira Nagar, Nashik 422009",
    },
    {
      name: "Store 5",
      code: "ST-05",
      type: SiteType.STORE,
      is24Hours: false,
      rackCount: 4,
      address: "Panchavati, Nashik 422003",
    },
    {
      name: "Store 6",
      code: "ST-06",
      type: SiteType.STORE,
      is24Hours: false,
      rackCount: 4,
      address: "Cidco, Nashik 422008",
    },
  ];

  const sitesByName: Record<string, { id: string; racks: Record<string, string> }> = {};

  for (const s of siteDefs) {
    const site = await prisma.site.create({
      data: {
        name: s.name,
        code: s.code,
        type: s.type,
        is24Hours: s.is24Hours,
        active: true,
        address: s.address,
      },
    });
    const racks: Record<string, string> = {};
    for (let i = 1; i <= s.rackCount; i++) {
      const rackCode = `R${i}`;
      const rack = await prisma.rack.create({
        data: {
          siteId: site.id,
          code: rackCode,
          name: `Rack ${rackCode}`,
          active: true,
        },
      });
      racks[rackCode] = rack.id;
    }
    sitesByName[s.name] = { id: site.id, racks };
  }

  // 4. Users
  const demoPasswordHash = await bcrypt.hash("StockRoom#2026", 10);

  const meera = await prisma.user.create({
    data: {
      username: "meera",
      fullName: "Meera Kulkarni",
      passwordHash: demoPasswordHash,
      roleId: roles[RoleCode.ADMINISTRATOR],
      active: true,
      mustChangePassword: false,
    },
  });

  const suresh = await prisma.user.create({
    data: {
      username: "suresh",
      fullName: "Suresh Patil",
      passwordHash: demoPasswordHash,
      roleId: roles[RoleCode.WAREHOUSE_MANAGER],
      active: true,
      mustChangePassword: false,
      siteAssignments: {
        create: [{ siteId: sitesByName["Satpur warehouse"].id }],
      },
    },
  });

  const anita = await prisma.user.create({
    data: {
      username: "anita",
      fullName: "Dr. Anita Deshpande",
      passwordHash: demoPasswordHash,
      roleId: roles[RoleCode.PHARMACIST],
      active: true,
      mustChangePassword: false,
      siteAssignments: {
        create: [{ siteId: sitesByName["College Road"].id }],
      },
    },
  });

  const storeMgr = await prisma.user.create({
    data: {
      username: "storemgr",
      fullName: "Rajesh Joshi",
      passwordHash: demoPasswordHash,
      roleId: roles[RoleCode.STORE_MANAGER],
      active: true,
      mustChangePassword: false,
      siteAssignments: {
        create: [
          { siteId: sitesByName["College Road"].id },
          { siteId: sitesByName["Nashik Road"].id },
          { siteId: sitesByName["Store 3"].id },
          { siteId: sitesByName["Store 5"].id },
        ],
      },
    },
  });

  const nashikMgr = await prisma.user.create({
    data: {
      username: "nashikmgr",
      fullName: "Kavita Deshmukh",
      passwordHash: demoPasswordHash,
      roleId: roles[RoleCode.STORE_MANAGER],
      active: true,
      mustChangePassword: false,
      siteAssignments: {
        create: [{ siteId: sitesByName["Nashik Road"].id }],
      },
    },
  });

  const staff = await prisma.user.create({
    data: {
      username: "staff",
      fullName: "Priya Sharma",
      passwordHash: demoPasswordHash,
      roleId: roles[RoleCode.STORE_STAFF],
      active: true,
      mustChangePassword: false,
      siteAssignments: {
        create: [{ siteId: sitesByName["College Road"].id }],
      },
    },
  });

  await prisma.user.create({
    data: {
      username: "former",
      fullName: "Former staff (sample)",
      passwordHash: demoPasswordHash,
      roleId: roles[RoleCode.STORE_STAFF],
      active: false,
      mustChangePassword: false,
      siteAssignments: {
        create: [{ siteId: sitesByName["Store 3"].id }],
      },
    },
  });

  // 5. Suppliers
  const sampleDist = await prisma.supplier.create({
    data: {
      name: "Sample Distributors",
      address: "Plot 8, MIDC Ambad, Nashik 422010",
      returnWindowDays: 60,
      active: true,
    },
  });

  const examplePharma = await prisma.supplier.create({
    data: {
      name: "Example Pharma",
      address: "42 Pharma Park, Gangapur Road, Nashik 422005",
      returnWindowDays: 90,
      active: true,
    },
  });

  // 6. Medicines & Pack Sizes
  const medDefs = [
    {
      name: "Paracetamol 500 mg tablet",
      genericName: "Paracetamol",
      manufacturer: "Cipla Ltd",
      form: "Tablet",
      strength: "500 mg",
      unitLabel: "tablets",
      hsnCode: "30049099",
      schedule: ScheduleType.NONE,
      unitCost: 0.92,
      packs: [
        { packName: "Strip of 10", unitsInPack: 10, barcode: "8901234500017", defaultCostPerPack: 9.2 },
        { packName: "Box of 100", unitsInPack: 100, barcode: null, defaultCostPerPack: 92.0 },
      ],
    },
    {
      name: "Amoxicillin 500 mg capsule",
      genericName: "Amoxicillin",
      manufacturer: "Sun Pharma",
      form: "Capsule",
      strength: "500 mg",
      unitLabel: "capsules",
      hsnCode: "30041030",
      schedule: ScheduleType.H,
      unitCost: 6.1,
      packs: [
        { packName: "Strip of 10", unitsInPack: 10, barcode: "8901234500024", defaultCostPerPack: 61.0 },
      ],
    },
    {
      name: "ORS sachet",
      genericName: "Oral Rehydration Salts",
      manufacturer: "FDC Ltd",
      form: "Sachet",
      strength: "21.8 g",
      unitLabel: "sachets",
      hsnCode: "30049099",
      schedule: ScheduleType.NONE,
      unitCost: 18.0,
      packs: [
        { packName: "Sachet", unitsInPack: 1, barcode: "8901234500031", defaultCostPerPack: 18.0 },
      ],
    },
    {
      name: "Cough syrup 100 ml",
      genericName: "Dextromethorphan + Chlorpheniramine",
      manufacturer: "Abbott",
      form: "Syrup",
      strength: "100 ml",
      unitLabel: "bottles",
      hsnCode: "30049099",
      schedule: ScheduleType.NONE,
      unitCost: 48.0,
      packs: [
        { packName: "Bottle of 100 ml", unitsInPack: 1, barcode: "8901234500048", defaultCostPerPack: 48.0 },
      ],
    },
    {
      name: "Atorvastatin 20 mg tablet",
      genericName: "Atorvastatin",
      manufacturer: "Dr. Reddy's",
      form: "Tablet",
      strength: "20 mg",
      unitLabel: "tablets",
      hsnCode: "30049099",
      schedule: ScheduleType.H,
      unitCost: 4.5,
      packs: [
        { packName: "Strip of 30", unitsInPack: 30, barcode: "8901234500055", defaultCostPerPack: 135.0 },
      ],
    },
    {
      name: "Salbutamol 2 mg tablet",
      genericName: null,
      manufacturer: "GSK",
      form: "Tablet",
      strength: "2 mg",
      unitLabel: "tablets",
      hsnCode: "30049099",
      schedule: ScheduleType.H,
      unitCost: 1.2,
      packs: [
        { packName: "Strip of 15", unitsInPack: 15, barcode: "8901234500062", defaultCostPerPack: 18.0 },
      ],
    },
    {
      name: "Ciprofloxacin 500 mg tablet",
      genericName: "Ciprofloxacin",
      manufacturer: "Cipla Ltd",
      form: "Tablet",
      strength: "500 mg",
      unitLabel: "tablets",
      hsnCode: "30042019",
      schedule: ScheduleType.H,
      unitCost: 5.4,
      packs: [
        { packName: "Strip of 10", unitsInPack: 10, barcode: "8901234500079", defaultCostPerPack: 54.0 },
      ],
    },
    {
      name: "Ambroxol syrup 100 ml",
      genericName: "Ambroxol",
      manufacturer: "Boehringer",
      form: "Syrup",
      strength: "100 ml",
      unitLabel: "bottles",
      hsnCode: "30049099",
      schedule: ScheduleType.NONE,
      unitCost: 42.0,
      packs: [
        { packName: "Bottle of 100 ml", unitsInPack: 1, barcode: "8901234500086", defaultCostPerPack: 42.0 },
      ],
    },
    {
      name: "Enalapril 5 mg tablet",
      genericName: "Enalapril",
      manufacturer: "Torrent Pharma",
      form: "Tablet",
      strength: "5 mg",
      unitLabel: "tablets",
      hsnCode: "30049099",
      schedule: ScheduleType.H,
      unitCost: 2.1,
      packs: [
        { packName: "Strip of 30", unitsInPack: 30, barcode: "8901234500093", defaultCostPerPack: 63.0 },
      ],
    },
    {
      name: "Iron sucrose injection 5 ml",
      genericName: "Iron sucrose",
      manufacturer: "Emcure",
      form: "Injection",
      strength: "5 ml",
      unitLabel: "ampoules",
      hsnCode: "30049099",
      schedule: ScheduleType.H,
      unitCost: 165.0,
      packs: [
        { packName: "Ampoule of 5 ml", unitsInPack: 1, barcode: "8901234500109", defaultCostPerPack: 165.0 },
      ],
    },
  ];

  const meds: Record<string, { id: string; packIds: string[] }> = {};
  for (const m of medDefs) {
    const created = await prisma.medicine.create({
      data: {
        name: m.name,
        genericName: m.genericName,
        manufacturer: m.manufacturer,
        form: m.form,
        strength: m.strength,
        unitLabel: m.unitLabel,
        hsnCode: m.hsnCode,
        schedule: m.schedule,
        unitCost: m.unitCost,
        packSizes: {
          create: m.packs,
        },
      },
      include: { packSizes: true },
    });
    meds[m.name] = {
      id: created.id,
      packIds: created.packSizes.map((p) => p.id),
    };
  }

  // 7. Batches
  const batchP2309 = await prisma.batch.create({
    data: {
      medicineId: meds["Paracetamol 500 mg tablet"].id,
      supplierId: sampleDist.id,
      batchNumber: "P2309",
      expiryDate: new Date("2026-12-31T00:00:00Z"),
      costPerUnit: 0.92,
    },
  });
  const batchP2403 = await prisma.batch.create({
    data: {
      medicineId: meds["Paracetamol 500 mg tablet"].id,
      supplierId: sampleDist.id,
      batchNumber: "P2403",
      expiryDate: new Date("2027-03-31T00:00:00Z"),
      costPerUnit: 0.92,
    },
  });
  const batchP2410 = await prisma.batch.create({
    data: {
      medicineId: meds["Paracetamol 500 mg tablet"].id,
      supplierId: sampleDist.id,
      batchNumber: "P2410",
      expiryDate: new Date("2027-06-30T00:00:00Z"),
      costPerUnit: 0.92,
    },
  });

  const batchA101 = await prisma.batch.create({
    data: {
      medicineId: meds["Amoxicillin 500 mg capsule"].id,
      supplierId: sampleDist.id,
      batchNumber: "A101",
      expiryDate: new Date("2027-01-31T00:00:00Z"),
      costPerUnit: 6.1,
    },
  });
  const batchA145 = await prisma.batch.create({
    data: {
      medicineId: meds["Amoxicillin 500 mg capsule"].id,
      supplierId: sampleDist.id,
      batchNumber: "A145",
      expiryDate: new Date("2027-09-30T00:00:00Z"),
      costPerUnit: 6.1,
    },
  });

  const batchO881 = await prisma.batch.create({
    data: {
      medicineId: meds["ORS sachet"].id,
      supplierId: sampleDist.id,
      batchNumber: "O881",
      expiryDate: new Date("2028-01-31T00:00:00Z"),
      costPerUnit: 18.0,
    },
  });

  const batchC552 = await prisma.batch.create({
    data: {
      medicineId: meds["Cough syrup 100 ml"].id,
      supplierId: sampleDist.id,
      batchNumber: "C552",
      expiryDate: new Date("2027-01-31T00:00:00Z"),
      costPerUnit: 48.0,
    },
  });

  const batchAT201 = await prisma.batch.create({
    data: {
      medicineId: meds["Atorvastatin 20 mg tablet"].id,
      supplierId: examplePharma.id,
      batchNumber: "AT201",
      expiryDate: new Date("2028-09-30T00:00:00Z"),
      costPerUnit: 4.5,
    },
  });
  const batchSB102 = await prisma.batch.create({
    data: {
      medicineId: meds["Salbutamol 2 mg tablet"].id,
      supplierId: examplePharma.id,
      batchNumber: "SB102",
      expiryDate: new Date("2027-11-30T00:00:00Z"),
      costPerUnit: 1.2,
    },
  });
  const batchCP301 = await prisma.batch.create({
    data: {
      medicineId: meds["Ciprofloxacin 500 mg tablet"].id,
      supplierId: examplePharma.id,
      batchNumber: "CP301",
      expiryDate: new Date("2028-01-31T00:00:00Z"),
      costPerUnit: 5.4,
    },
  });
  const batchAB401 = await prisma.batch.create({
    data: {
      medicineId: meds["Ambroxol syrup 100 ml"].id,
      supplierId: examplePharma.id,
      batchNumber: "AB401",
      expiryDate: new Date("2027-06-30T00:00:00Z"),
      costPerUnit: 42.0,
    },
  });
  const batchEN501 = await prisma.batch.create({
    data: {
      medicineId: meds["Enalapril 5 mg tablet"].id,
      supplierId: examplePharma.id,
      batchNumber: "EN501",
      expiryDate: new Date("2028-08-31T00:00:00Z"),
      costPerUnit: 2.1,
    },
  });
  const batchIS601 = await prisma.batch.create({
    data: {
      medicineId: meds["Iron sucrose injection 5 ml"].id,
      supplierId: examplePharma.id,
      batchNumber: "IS601",
      expiryDate: new Date("2027-05-31T00:00:00Z"),
      costPerUnit: 165.0,
    },
  });

  // 8. Stock Balances (Reconciled with PDF screens)
  const balanceEntries = [
    // Paracetamol 500 mg: 2400 + 140 + 0 + 320 + 60 + 210 + 90 = 3,220 (+ 200 in transit)
    { site: "Satpur warehouse", rack: "R1", batchId: batchP2403.id, qty: 2400, transit: 200 },
    { site: "College Road", rack: "R2", batchId: batchP2403.id, qty: 140, transit: 0 },
    { site: "Store 3", rack: "R1", batchId: batchP2309.id, qty: 240, transit: 0 },
    { site: "Store 3", rack: "R1", batchId: batchP2403.id, qty: 80, transit: 0 },
    { site: "Store 4", rack: "R1", batchId: batchP2410.id, qty: 60, transit: 0 },
    { site: "Store 5", rack: "R1", batchId: batchP2403.id, qty: 210, transit: 0 },
    { site: "Store 6", rack: "R1", batchId: batchP2410.id, qty: 90, transit: 0 },

    // Amoxicillin 500 mg: College Road A101=6 (R2), A145=300 (R5), Store 4 A101=84 (total A101=90)
    { site: "College Road", rack: "R2", batchId: batchA101.id, qty: 6, transit: 0 },
    { site: "College Road", rack: "R5", batchId: batchA145.id, qty: 300, transit: 0 },
    { site: "Satpur warehouse", rack: "R2", batchId: batchA145.id, qty: 450, transit: 0 },
    { site: "Store 4", rack: "R2", batchId: batchA101.id, qty: 84, transit: 0 },

    // ORS sachet: Satpur 260 (+ 50 in transit), College Road 20 (R2)
    { site: "Satpur warehouse", rack: "R2", batchId: batchO881.id, qty: 260, transit: 50 },
    { site: "College Road", rack: "R2", batchId: batchO881.id, qty: 20, transit: 0 },

    // Cough syrup: Satpur 12 (expiring Jan 2027 -> Rs 576.00)
    { site: "Satpur warehouse", rack: "R3", batchId: batchC552.id, qty: 12, transit: 0 },

    // Remaining medicines
    { site: "Satpur warehouse", rack: "R4", batchId: batchAT201.id, qty: 600, transit: 0 },
    { site: "College Road", rack: "R3", batchId: batchAT201.id, qty: 120, transit: 0 },
    { site: "Satpur warehouse", rack: "R4", batchId: batchSB102.id, qty: 300, transit: 0 },
    { site: "Satpur warehouse", rack: "R5", batchId: batchCP301.id, qty: 400, transit: 0 },
    { site: "College Road", rack: "R3", batchId: batchCP301.id, qty: 80, transit: 0 },
    { site: "Satpur warehouse", rack: "R6", batchId: batchAB401.id, qty: 48, transit: 0 },
    { site: "Satpur warehouse", rack: "R7", batchId: batchEN501.id, qty: 450, transit: 0 },
    { site: "Satpur warehouse", rack: "R8", batchId: batchIS601.id, qty: 60, transit: 0 },
  ];

  for (const b of balanceEntries) {
    await prisma.stockBalance.create({
      data: {
        siteId: sitesByName[b.site].id,
        rackId: sitesByName[b.site].racks[b.rack],
        batchId: b.batchId,
        quantity: b.qty,
        inTransitQty: b.transit,
      },
    });
  }

  // 9. Stock Movements for College Road Paracetamol 500 mg Stock Card (Page 15)
  await prisma.stockMovement.createMany({
    data: [
      {
        siteId: sitesByName["College Road"].id,
        medicineId: meds["Paracetamol 500 mg tablet"].id,
        batchId: batchP2403.id,
        movementType: MovementType.TRANSFER_IN,
        quantityChange: 200,
        balanceAfter: 200,
        referenceType: "TRANSFER",
        referenceId: "seed-tr-0075",
        referenceNumber: "TR-0075",
        reason: "Stock replenishment",
        createdById: storeMgr.id,
        createdAt: new Date("2026-12-14T11:10:00Z"),
      },
      {
        siteId: sitesByName["College Road"].id,
        medicineId: meds["Paracetamol 500 mg tablet"].id,
        batchId: batchP2403.id,
        movementType: MovementType.ISSUE,
        quantityChange: -10,
        balanceAfter: 190,
        referenceType: "ISSUE",
        referenceId: "seed-iss-001",
        referenceNumber: "ISS-0001",
        reason: "Patient counter issue",
        createdById: staff.id,
        createdAt: new Date("2026-12-15T10:05:00Z"),
      },
      {
        siteId: sitesByName["College Road"].id,
        medicineId: meds["Paracetamol 500 mg tablet"].id,
        batchId: batchP2403.id,
        movementType: MovementType.ISSUE,
        quantityChange: -50,
        balanceAfter: 140,
        referenceType: "ISSUE",
        referenceId: "seed-iss-002",
        referenceNumber: "ISS-0002",
        reason: "Patient counter issue",
        createdById: staff.id,
        createdAt: new Date("2026-12-16T09:40:00Z"),
      },
    ],
  });

  // 10. Purchase Order PO-0142 (Pages 1, 5, 12, 30, 35, 52)
  const po142 = await prisma.purchaseOrder.create({
    data: {
      orderNumber: "PO-0142",
      supplierId: sampleDist.id,
      deliverySiteId: sitesByName["Satpur warehouse"].id,
      orderDate: new Date("2026-12-14T00:00:00Z"),
      status: PurchaseOrderStatus.PART_DELIVERED,
      totalAmount: 7570.0,
      createdById: suresh.id,
      items: {
        create: [
          {
            medicineId: meds["Paracetamol 500 mg tablet"].id,
            packSizeId: meds["Paracetamol 500 mg tablet"].packIds[0],
            packName: "Strip of 10",
            unitsInPack: 10,
            packsOrdered: 100,
            unitsOrdered: 1000,
            unitsReceived: 400,
            costPerPack: 9.2,
            lineTotal: 920.0,
          },
          {
            medicineId: meds["Amoxicillin 500 mg capsule"].id,
            packSizeId: meds["Amoxicillin 500 mg capsule"].packIds[0],
            packName: "Strip of 10",
            unitsInPack: 10,
            packsOrdered: 50,
            unitsOrdered: 500,
            unitsReceived: 0,
            costPerPack: 61.0,
            lineTotal: 3050.0,
          },
          {
            medicineId: meds["ORS sachet"].id,
            packSizeId: meds["ORS sachet"].packIds[0],
            packName: "Sachet",
            unitsInPack: 1,
            packsOrdered: 200,
            unitsOrdered: 200,
            unitsReceived: 0,
            costPerPack: 18.0,
            lineTotal: 3600.0,
          },
        ],
      },
    },
    include: { items: true },
  });

  await prisma.goodsReceipt.create({
    data: {
      receiptNumber: "GRN-0084",
      purchaseOrderId: po142.id,
      supplierId: sampleDist.id,
      siteId: sitesByName["Satpur warehouse"].id,
      receivedAt: new Date("2026-12-15T14:20:00Z"),
      receivedById: suresh.id,
      items: {
        create: [
          {
            purchaseOrderItemId: po142.items[0].id,
            medicineId: meds["Paracetamol 500 mg tablet"].id,
            batchId: batchP2403.id,
            quantityReceived: 400,
            expiryDate: new Date("2027-03-31T00:00:00Z"),
          },
        ],
      },
    },
  });

  // 11. Stock Requests & Transfers (TR-0087, TR-0081, TR-0079)
  const req1 = await prisma.stockRequest.create({
    data: {
      requestNumber: "REQ-0031",
      fromSiteId: sitesByName["Nashik Road"].id,
      toSiteId: sitesByName["Satpur warehouse"].id,
      status: StockRequestStatus.DISPATCHED,
      notes: "Urgent replenishment for Paracetamol & ORS",
      requestedById: nashikMgr.id,
      items: {
        create: [
          {
            medicineId: meds["Paracetamol 500 mg tablet"].id,
            requestedQty: 200,
            dispatchedQty: 200,
          },
          {
            medicineId: meds["ORS sachet"].id,
            requestedQty: 50,
            dispatchedQty: 50,
          },
        ],
      },
    },
  });

  await prisma.stockRequest.create({
    data: {
      requestNumber: "REQ-0032",
      fromSiteId: sitesByName["College Road"].id,
      toSiteId: sitesByName["Satpur warehouse"].id,
      status: StockRequestStatus.SUBMITTED,
      notes: "Weekly store replenishment",
      requestedById: storeMgr.id,
      items: {
        create: [
          {
            medicineId: meds["Paracetamol 500 mg tablet"].id,
            requestedQty: 500,
            dispatchedQty: 0,
          },
          {
            medicineId: meds["ORS sachet"].id,
            requestedQty: 100,
            dispatchedQty: 0,
          },
        ],
      },
    },
  });

  await prisma.transfer.create({
    data: {
      transferNumber: "TR-0087",
      fromSiteId: sitesByName["Satpur warehouse"].id,
      toSiteId: sitesByName["Nashik Road"].id,
      stockRequestId: req1.id,
      vehicleNumber: "MH-15-GK-4021",
      driverName: "Ramesh Pawar",
      status: TransferStatus.ON_THE_VAN,
      sentAt: new Date("2026-12-16T09:30:00Z"),
      dispatchedById: suresh.id,
      items: {
        create: [
          {
            medicineId: meds["Paracetamol 500 mg tablet"].id,
            batchId: batchP2403.id,
            requestedQty: 200,
            sentQty: 200,
          },
          {
            medicineId: meds["ORS sachet"].id,
            batchId: batchO881.id,
            requestedQty: 50,
            sentQty: 50,
          },
        ],
      },
    },
  });

  await prisma.transfer.create({
    data: {
      transferNumber: "TR-0081",
      fromSiteId: sitesByName["Satpur warehouse"].id,
      toSiteId: sitesByName["Store 5"].id,
      vehicleNumber: "MH-15-GK-4021",
      driverName: "Ramesh Pawar",
      status: TransferStatus.SHORT_OPEN,
      sentAt: new Date("2026-12-14T10:15:00Z"),
      receivedAt: new Date("2026-12-14T15:00:00Z"),
      dispatchedById: suresh.id,
      receivedById: storeMgr.id,
      managerNote: "1 strip short in outer box; box seal intact.",
      shortfallTotal: 6,
      items: {
        create: [
          {
            medicineId: meds["Paracetamol 500 mg tablet"].id,
            batchId: batchP2403.id,
            requestedQty: 216,
            sentQty: 216,
            receivedQty: 210,
            shortfallQty: 6,
          },
        ],
      },
    },
  });

  await prisma.transfer.create({
    data: {
      transferNumber: "TR-0079",
      fromSiteId: sitesByName["Satpur warehouse"].id,
      toSiteId: sitesByName["Store 3"].id,
      vehicleNumber: "MH-15-GK-4021",
      driverName: "Ramesh Pawar",
      status: TransferStatus.RECEIVED,
      sentAt: new Date("2026-12-12T09:00:00Z"),
      receivedAt: new Date("2026-12-12T13:45:00Z"),
      dispatchedById: suresh.id,
      receivedById: storeMgr.id,
      shortfallTotal: 0,
      items: {
        create: [
          {
            medicineId: meds["Paracetamol 500 mg tablet"].id,
            batchId: batchP2403.id,
            requestedQty: 80,
            sentQty: 80,
            receivedQty: 80,
            shortfallQty: 0,
          },
        ],
      },
    },
  });

  // 12. Pending Stock Count for Approval (Page 1 & Page 14)
  await prisma.stockCount.create({
    data: {
      countNumber: "CNT-0014",
      siteId: sitesByName["College Road"].id,
      rackId: sitesByName["College Road"].racks["R2"],
      status: StockCountStatus.PENDING_APPROVAL,
      countedById: staff.id,
      submittedAt: new Date("2026-12-16T08:45:00Z"),
      items: {
        create: [
          {
            medicineId: meds["Paracetamol 500 mg tablet"].id,
            batchId: batchP2403.id,
            expectedQty: 500,
            countedQty: 498,
            difference: -2,
            status: StockCountItemStatus.PENDING,
          },
          {
            medicineId: meds["Amoxicillin 500 mg capsule"].id,
            batchId: batchA101.id,
            expectedQty: 90,
            countedQty: 88,
            difference: -2,
            status: StockCountItemStatus.PENDING,
          },
        ],
      },
    },
  });

  // 13. Schedule H Register entries (Page 16)
  const rx1 = await prisma.prescription.create({
    data: {
      doctorName: "Dr. Sample",
      registrationNumber: "MH-00000",
      prescriptionDate: new Date("2026-12-14T00:00:00Z"),
    },
  });
  const rx2 = await prisma.prescription.create({
    data: {
      doctorName: "Dr. Example",
      registrationNumber: "MH-00001",
      prescriptionDate: new Date("2026-12-16T00:00:00Z"),
    },
  });

  await prisma.scheduleHIssue.createMany({
    data: [
      {
        siteId: sitesByName["College Road"].id,
        medicineId: meds["Amoxicillin 500 mg capsule"].id,
        batchId: batchA101.id,
        prescriptionId: rx1.id,
        quantity: 10,
        issuedById: anita.id,
        issuedAt: new Date("2026-12-14T14:00:00Z"),
      },
      {
        siteId: sitesByName["College Road"].id,
        medicineId: meds["Amoxicillin 500 mg capsule"].id,
        batchId: batchA101.id,
        prescriptionId: rx2.id,
        quantity: 6,
        issuedById: anita.id,
        issuedAt: new Date("2026-12-16T10:15:00Z"),
      },
    ],
  });

  // 14. Initial Audit Log
  await prisma.auditLog.create({
    data: {
      userId: meera.id,
      action: "SYSTEM_SEED",
      entityType: "Organization",
      entityId: "Greenkettle Pharmacy Group",
      details: { sites: 7, medicines: 10, users: 7 },
    },
  });

  console.log("[seed] Seed completed successfully.");
  });
}

main()
  .catch((e) => {
    console.error("[seed] Error:", e);
    process.exit(1);
  })
  .finally(async () => {
    await basePrisma.$disconnect();
  });
