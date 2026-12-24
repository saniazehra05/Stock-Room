import {
  AdjustmentReason,
  AdjustmentStatus,
  ApprovalDecision,
  MovementType,
  Prisma,
  PurchaseOrderStatus,
  RoleCode,
  ScheduleType,
  StockCountItemStatus,
  StockCountStatus,
  StockRequestStatus,
  SupplierReturnStatus,
  TransferStatus,
} from "@prisma/client";
import { prisma, type PrismaTransactionClient } from "../config/database";
import { ApiError } from "../errors/api-error";
import { generateNextNumber, writeAuditLog } from "../lib/audit";
import { getCurrentOrganizationId } from "../lib/tenant-context";
import {
  allocateFefoBatches,
  canRoleApproveAdjustment,
  canRoleApproveCountDifference,
  evaluateTransferShortage,
  requiresAdminForAdjustment,
} from "../lib/business-rules";

function requireOrganizationId(): string {
  const organizationId = getCurrentOrganizationId();
  if (!organizationId) {
    throw new ApiError(500, "ORGANIZATION_CONTEXT_REQUIRED", "Organization context is required.");
  }
  return organizationId;
}

export async function applyStockDelta(
  tx: PrismaTransactionClient,
  params: {
    siteId: string;
    medicineId: string;
    batchId: string;
    rackId?: string | null;
    delta: number;
    movementType: MovementType;
    referenceType: string;
    referenceId: string;
    referenceNumber?: string | null;
    reason?: string | null;
    reversedMovementId?: string | null;
    createdById: string;
    expectedVersion?: number;
  }
) {
  const existing = await tx.stockBalance.findUnique({
    where: {
      siteId_batchId: {
        siteId: params.siteId,
        batchId: params.batchId,
      },
    },
  });

  if (
    params.expectedVersion !== undefined &&
    existing &&
    existing.version !== params.expectedVersion
  ) {
    throw new ApiError(
      409,
      "CONCURRENCY_CONFLICT",
      "Someone else used this batch. Check the new figures. Your entry has not been saved."
    );
  }

  const currentQty = existing?.quantity ?? 0;
  const newQty = currentQty + params.delta;

  if (newQty < 0) {
    throw new ApiError(
      409,
      "INSUFFICIENT_STOCK",
      `Insufficient stock in batch. Available: ${currentQty}, requested change: ${params.delta}.`
    );
  }

  let updatedBalance;
  if (existing) {
    const res = await tx.stockBalance.updateMany({
      where: {
        id: existing.id,
        version: existing.version,
      },
      data: {
        quantity: newQty,
        rackId: params.rackId !== undefined ? params.rackId : existing.rackId,
        version: { increment: 1 },
      },
    });
    if (res.count === 0) {
      throw new ApiError(
        409,
        "CONCURRENCY_CONFLICT",
        "Someone else used this batch. Check the new figures. Your entry has not been saved."
      );
    }
    updatedBalance = await tx.stockBalance.findUniqueOrThrow({
      where: { id: existing.id },
    });
  } else {
    updatedBalance = await tx.stockBalance.create({
      data: {
        siteId: params.siteId,
        batchId: params.batchId,
        rackId: params.rackId ?? null,
        quantity: newQty,
        inTransitQty: 0,
        version: 1,
      },
    });
  }

  const movement = await tx.stockMovement.create({
    data: {
      siteId: params.siteId,
      medicineId: params.medicineId,
      batchId: params.batchId,
      movementType: params.movementType,
      quantityChange: params.delta,
      balanceAfter: newQty,
      referenceType: params.referenceType,
      referenceId: params.referenceId,
      referenceNumber: params.referenceNumber ?? null,
      reason: params.reason ?? null,
      reversedMovementId: params.reversedMovementId ?? null,
      createdById: params.createdById,
    },
  });

  return { balance: updatedBalance, movement };
}

export async function issueMedicineTransaction(params: {
  userId: string;
  userRole: RoleCode;
  siteId: string;
  medicineId: string;
  quantity: number;
  selectedLines?: { batchId: string; quantity: number; expectedVersion?: number }[];
  overrideReason?: string;
  prescription?: {
    doctorName: string;
    registrationNumber: string;
    prescriptionDate: string;
  };
  idempotencyKey?: string;
}) {
  if (params.quantity <= 0) {
    throw new ApiError(400, "VALIDATION_ERROR", "Quantity must be greater than zero.");
  }

  const medicine = await prisma.medicine.findUnique({
    where: { id: params.medicineId },
  });
  if (!medicine) {
    throw new ApiError(404, "NOT_FOUND", "Medicine not found.");
  }

  if (medicine.schedule === ScheduleType.H) {
    if (params.userRole !== RoleCode.PHARMACIST) {
      throw new ApiError(
        403,
        "SCHEDULE_H_PHARMACIST_ONLY",
        "Schedule H medicine. Please call the pharmacist. You cannot issue it."
      );
    }
    if (
      !params.prescription?.doctorName?.trim() ||
      !params.prescription?.registrationNumber?.trim() ||
      !params.prescription?.prescriptionDate?.trim()
    ) {
      throw new ApiError(
        400,
        "PRESCRIPTION_REQUIRED",
        "Schedule H medicine requires doctor name, registration number, and prescription date."
      );
    }
  }

  return prisma.$transaction(async (tx) => {
    if (params.idempotencyKey) {
      const existingAudit = await tx.auditLog.findFirst({
        where: {
          action: "ISSUE_MEDICINE",
          entityId: params.idempotencyKey,
        },
      });
      if (existingAudit) {
        return { deduplicated: true, details: existingAudit.details };
      }
    }

    const balances = await tx.stockBalance.findMany({
      where: {
        siteId: params.siteId,
        batch: { medicineId: params.medicineId },
        quantity: { gt: 0 },
      },
      include: { batch: true, rack: true },
    });

    const fefo = allocateFefoBatches(
      balances.map((b) => ({
        batchId: b.batchId,
        batchNumber: b.batch.batchNumber,
        expiryDate: b.batch.expiryDate,
        rackCode: b.rack?.code ?? null,
        availableQty: b.quantity,
        returnBlocked: b.batch.returnBlocked,
      })),
      params.quantity
    );

    let linesToIssue: {
      batchId: string;
      batchNumber: string;
      quantity: number;
      expectedVersion?: number;
    }[] = [];

    if (params.selectedLines && params.selectedLines.length > 0) {
      const sum = params.selectedLines.reduce((acc, l) => acc + l.quantity, 0);
      if (sum !== params.quantity) {
        throw new ApiError(
          400,
          "VALIDATION_ERROR",
          "Selected batch quantities must equal the requested issue quantity."
        );
      }

      // Check if user overrode FEFO suggestion
      const matchesFefo =
        params.selectedLines.length === fefo.allocations.length &&
        params.selectedLines.every((sl) => {
          const match = fefo.allocations.find((fa) => fa.batchId === sl.batchId);
          return match && match.takeQty === sl.quantity;
        });

      if (!matchesFefo) {
        if (params.userRole !== RoleCode.PHARMACIST) {
          throw new ApiError(
            403,
            "FORBIDDEN",
            "Only a pharmacist can select an alternative batch."
          );
        }
        if (!params.overrideReason?.trim()) {
          throw new ApiError(
            400,
            "OVERRIDE_REASON_REQUIRED",
            "A reason is required when selecting an alternative batch."
          );
        }
      }

      for (const sl of params.selectedLines) {
        const bal = balances.find((b) => b.batchId === sl.batchId);
        if (!bal) {
          throw new ApiError(400, "BATCH_UNAVAILABLE", "Selected batch has no stock at this site.");
        }
        if (bal.batch.returnBlocked) {
          throw new ApiError(
            400,
            "BATCH_RETURN_BLOCKED",
            `Batch ${bal.batch.batchNumber} is on supplier return and blocked from issue.`
          );
        }
        linesToIssue.push({
          batchId: sl.batchId,
          batchNumber: bal.batch.batchNumber,
          quantity: sl.quantity,
          expectedVersion: sl.expectedVersion,
        });
      }
    } else {
      if (fefo.shortfall > 0) {
        throw new ApiError(
          409,
          "INSUFFICIENT_STOCK",
          `Not enough unblocked stock at this site. Available: ${fefo.totalAllocated}, requested: ${params.quantity}.`
        );
      }
      linesToIssue = fefo.allocations.map((a) => ({
        batchId: a.batchId,
        batchNumber: a.batchNumber,
        quantity: a.takeQty,
      }));
    }

    const issueRef =
      params.idempotencyKey ||
      (await generateNextNumber("ISS", () =>
        tx.stockMovement.count({ where: { movementType: MovementType.ISSUE } })
      ));

    let prescriptionId: string | null = null;
    if (medicine.schedule === ScheduleType.H && params.prescription) {
      const rx = await tx.prescription.create({
        data: {
          doctorName: params.prescription.doctorName.trim(),
          registrationNumber: params.prescription.registrationNumber.trim(),
          prescriptionDate: new Date(params.prescription.prescriptionDate),
        },
      });
      prescriptionId = rx.id;
    }

    const issuedSummary: { batchNumber: string; quantity: number }[] = [];

    for (const line of linesToIssue) {
      const { movement } = await applyStockDelta(tx, {
        siteId: params.siteId,
        medicineId: params.medicineId,
        batchId: line.batchId,
        delta: -line.quantity,
        movementType: MovementType.ISSUE,
        referenceType: "ISSUE",
        referenceId: issueRef,
        referenceNumber: issueRef,
        reason: params.overrideReason?.trim()
          ? `Alternative batch override: ${params.overrideReason.trim()}`
          : "Dispensed via FEFO",
        createdById: params.userId,
        expectedVersion: line.expectedVersion,
      });

      if (medicine.schedule === ScheduleType.H && prescriptionId) {
        await tx.scheduleHIssue.create({
          data: {
            siteId: params.siteId,
            medicineId: params.medicineId,
            batchId: line.batchId,
            prescriptionId,
            quantity: line.quantity,
            issuedById: params.userId,
            stockMovementId: movement.id,
          },
        });
      }

      issuedSummary.push({
        batchNumber: line.batchNumber,
        quantity: line.quantity,
      });
    }

    await writeAuditLog(tx, {
      userId: params.userId,
      siteId: params.siteId,
      action: "ISSUE_MEDICINE",
      entityType: "Medicine",
      entityId: params.idempotencyKey || medicine.id,
      details: {
        issueRef,
        medicineName: medicine.name,
        totalQuantity: params.quantity,
        schedule: medicine.schedule,
        overrideReason: params.overrideReason ?? null,
        batches: issuedSummary,
      },
    });

    return {
      deduplicated: false,
      issueRef,
      medicineName: medicine.name,
      unitLabel: medicine.unitLabel,
      schedule: medicine.schedule,
      totalQuantity: params.quantity,
      batches: issuedSummary,
    };
  });
}

export async function receiveDeliveryTransaction(params: {
  userId: string;
  purchaseOrderId: string;
  idempotencyKey?: string;
  items: {
    purchaseOrderItemId: string;
    arrivedNow: number;
    batchNumber: string;
    expiryDate: string;
  }[];
}) {
  return prisma.$transaction(async (tx) => {
    if (params.idempotencyKey) {
      const existing = await tx.goodsReceipt.findUnique({
        where: {
          organizationId_idempotencyKey: {
            organizationId: requireOrganizationId(),
            idempotencyKey: params.idempotencyKey,
          },
        },
      });
      if (existing) {
        return { deduplicated: true, receiptNumber: existing.receiptNumber };
      }
    }

    const po = await tx.purchaseOrder.findUnique({
      where: { id: params.purchaseOrderId },
      include: {
        items: { include: { medicine: true } },
        deliverySite: true,
        supplier: true,
      },
    });

    if (!po) {
      throw new ApiError(404, "NOT_FOUND", "Purchase order not found.");
    }

    const activeLines = params.items.filter((i) => i.arrivedNow > 0);
    if (activeLines.length === 0) {
      throw new ApiError(
        400,
        "VALIDATION_ERROR",
        "Enter at least one arrived quantity greater than 0."
      );
    }

    for (const line of activeLines) {
      const poItem = po.items.find((i) => i.id === line.purchaseOrderItemId);
      if (!poItem) {
        throw new ApiError(400, "VALIDATION_ERROR", "Invalid purchase order line item.");
      }
      if (!line.batchNumber.trim()) {
        throw new ApiError(
          400,
          "BATCH_REQUIRED",
          `${poItem.medicine.name}: batch number is required.`
        );
      }
      if (!line.expiryDate.trim()) {
        throw new ApiError(
          400,
          "EXPIRY_REQUIRED",
          `${poItem.medicine.name}: expiry date is required.`
        );
      }
      const parsedExpiry = new Date(line.expiryDate);
      if (Number.isNaN(parsedExpiry.getTime())) {
        throw new ApiError(
          400,
          "INVALID_EXPIRY",
          `${poItem.medicine.name}: invalid expiry date.`
        );
      }
      const totalAfter = poItem.unitsReceived + line.arrivedNow;
      if (totalAfter > poItem.unitsOrdered) {
        throw new ApiError(
          400,
          "EXCEEDS_ORDERED",
          `${poItem.medicine.name}: ${totalAfter} is more than the ${poItem.unitsOrdered} ordered. Change it to save.`
        );
      }
    }

    const receiptNumber = await generateNextNumber("GRN", () => tx.goodsReceipt.count());

    const receipt = await tx.goodsReceipt.create({
      data: {
        receiptNumber,
        purchaseOrderId: po.id,
        supplierId: po.supplierId,
        siteId: po.deliverySiteId,
        receivedById: params.userId,
        idempotencyKey: params.idempotencyKey ?? null,
      },
    });

    for (const line of activeLines) {
      const poItem = po.items.find((i) => i.id === line.purchaseOrderItemId)!;
      const expiryDate = new Date(line.expiryDate);
      const costPerUnit =
        poItem.unitsInPack > 0
          ? Number(poItem.costPerPack) / poItem.unitsInPack
          : Number(poItem.costPerPack);

      const batch = await tx.batch.upsert({
        where: {
          medicineId_batchNumber: {
            medicineId: poItem.medicineId,
            batchNumber: line.batchNumber.trim(),
          },
        },
        update: {
          expiryDate,
          supplierId: po.supplierId,
        },
        create: {
          medicineId: poItem.medicineId,
          supplierId: po.supplierId,
          batchNumber: line.batchNumber.trim(),
          expiryDate,
          costPerUnit,
        },
      });

      await tx.goodsReceiptItem.create({
        data: {
          goodsReceiptId: receipt.id,
          purchaseOrderItemId: poItem.id,
          medicineId: poItem.medicineId,
          batchId: batch.id,
          quantityReceived: line.arrivedNow,
          expiryDate,
        },
      });

      await tx.purchaseOrderItem.update({
        where: { id: poItem.id },
        data: { unitsReceived: { increment: line.arrivedNow } },
      });

      await applyStockDelta(tx, {
        siteId: po.deliverySiteId,
        medicineId: poItem.medicineId,
        batchId: batch.id,
        delta: line.arrivedNow,
        movementType: MovementType.RECEIPT,
        referenceType: "GOODS_RECEIPT",
        referenceId: receipt.id,
        referenceNumber: po.orderNumber,
        reason: `Delivery received for ${po.orderNumber} (${receiptNumber})`,
        createdById: params.userId,
      });
    }

    const updatedPoItems = await tx.purchaseOrderItem.findMany({
      where: { purchaseOrderId: po.id },
    });
    const allReceived = updatedPoItems.every((i) => i.unitsReceived >= i.unitsOrdered);

    await tx.purchaseOrder.update({
      where: { id: po.id },
      data: {
        status: allReceived ? PurchaseOrderStatus.RECEIVED : PurchaseOrderStatus.PART_DELIVERED,
      },
    });

    await writeAuditLog(tx, {
      userId: params.userId,
      siteId: po.deliverySiteId,
      action: "RECEIVE_DELIVERY",
      entityType: "PurchaseOrder",
      entityId: po.id,
      details: {
        orderNumber: po.orderNumber,
        receiptNumber,
        linesCount: activeLines.length,
      },
    });

    return {
      deduplicated: false,
      receiptNumber,
      orderNumber: po.orderNumber,
      siteName: po.deliverySite.name,
    };
  });
}

export async function dispatchTransferTransaction(params: {
  userId: string;
  fromSiteId: string;
  toSiteId: string;
  stockRequestId?: string;
  vehicleNumber?: string;
  driverName?: string;
  idempotencyKey?: string;
  items: {
    medicineId: string;
    batchId: string;
    requestedQty?: number;
    sendQty: number;
    overrideReason?: string;
    expectedVersion?: number;
  }[];
}) {
  if (params.fromSiteId === params.toSiteId) {
    throw new ApiError(400, "VALIDATION_ERROR", "Source and destination sites must differ.");
  }
  if (params.items.length === 0) {
    throw new ApiError(400, "VALIDATION_ERROR", "Add at least one medicine to dispatch.");
  }

  return prisma.$transaction(async (tx) => {
    if (params.idempotencyKey) {
      const existing = await tx.transfer.findUnique({
        where: {
          organizationId_idempotencyKey: {
            organizationId: requireOrganizationId(),
            idempotencyKey: params.idempotencyKey,
          },
        },
      });
      if (existing) {
        return {
          deduplicated: true,
          transferId: existing.id,
          transferNumber: existing.transferNumber,
        };
      }
    }

    const toSite = await tx.site.findUnique({ where: { id: params.toSiteId } });
    if (!toSite || !toSite.active) {
      throw new ApiError(400, "INVALID_SITE", "Destination site is invalid or inactive.");
    }

    const transferNumber = await generateNextNumber("TR", () => tx.transfer.count());

    const transfer = await tx.transfer.create({
      data: {
        transferNumber,
        fromSiteId: params.fromSiteId,
        toSiteId: params.toSiteId,
        stockRequestId: params.stockRequestId ?? null,
        vehicleNumber: params.vehicleNumber?.trim() || null,
        driverName: params.driverName?.trim() || null,
        status: TransferStatus.ON_THE_VAN,
        dispatchedById: params.userId,
        idempotencyKey: params.idempotencyKey ?? null,
      },
    });

    for (const line of params.items) {
      if (line.sendQty <= 0) {
        throw new ApiError(400, "VALIDATION_ERROR", "Send quantity must be positive.");
      }

      const batch = await tx.batch.findUnique({ where: { id: line.batchId } });
      if (!batch) {
        throw new ApiError(404, "NOT_FOUND", "Selected batch not found.");
      }
      if (batch.returnBlocked) {
        throw new ApiError(
          400,
          "BATCH_RETURN_BLOCKED",
          `Batch ${batch.batchNumber} is placed on return and blocked from transfer.`
        );
      }

      // Check FEFO at source warehouse
      const allSiteBatches = await tx.stockBalance.findMany({
        where: {
          siteId: params.fromSiteId,
          batch: { medicineId: line.medicineId, returnBlocked: false },
          quantity: { gt: 0 },
        },
        include: { batch: true },
        orderBy: { batch: { expiryDate: "asc" } },
      });

      const earliestBatch = allSiteBatches[0];
      if (
        earliestBatch &&
        earliestBatch.batchId !== line.batchId &&
        !line.overrideReason?.trim()
      ) {
        throw new ApiError(
          400,
          "OVERRIDE_REASON_REQUIRED",
          `Batch ${earliestBatch.batch.batchNumber} expires earlier. Enter a reason to use batch ${batch.batchNumber} instead.`
        );
      }

      const { balance } = await applyStockDelta(tx, {
        siteId: params.fromSiteId,
        medicineId: line.medicineId,
        batchId: line.batchId,
        delta: -line.sendQty,
        movementType: MovementType.TRANSFER_OUT,
        referenceType: "TRANSFER",
        referenceId: transfer.id,
        referenceNumber: transferNumber,
        reason: line.overrideReason?.trim()
          ? `Dispatched to ${toSite.name} (${line.overrideReason.trim()})`
          : `Dispatched to ${toSite.name}`,
        createdById: params.userId,
        expectedVersion: line.expectedVersion,
      });

      // Track stock as in-transit (not available as on-hand stock at either location)
      await tx.stockBalance.update({
        where: { id: balance.id },
        data: { inTransitQty: { increment: line.sendQty } },
      });

      await tx.transferItem.create({
        data: {
          transferId: transfer.id,
          medicineId: line.medicineId,
          batchId: line.batchId,
          requestedQty: line.requestedQty ?? line.sendQty,
          sentQty: line.sendQty,
          overrideReason: line.overrideReason?.trim() || null,
        },
      });
    }

    if (params.stockRequestId) {
      await tx.stockRequest.update({
        where: { id: params.stockRequestId },
        data: { status: StockRequestStatus.DISPATCHED },
      });
    }

    await writeAuditLog(tx, {
      userId: params.userId,
      siteId: params.fromSiteId,
      action: "DISPATCH_TRANSFER",
      entityType: "Transfer",
      entityId: transfer.id,
      details: {
        transferNumber,
        toSiteName: toSite.name,
        vehicleNumber: params.vehicleNumber ?? null,
        driverName: params.driverName ?? null,
      },
    });

    return {
      deduplicated: false,
      transferId: transfer.id,
      transferNumber,
      toSiteName: toSite.name,
    };
  });
}

export async function receiveTransferTransaction(params: {
  userId: string;
  siteId: string;
  transferId: string;
  managerNote?: string;
  items: { transferItemId: string; arrivedQty: number }[];
}) {
  return prisma.$transaction(async (tx) => {
    const transfer = await tx.transfer.findUnique({
      where: { id: params.transferId },
      include: {
        fromSite: true,
        toSite: true,
        items: { include: { medicine: true, batch: true } },
      },
    });

    if (!transfer) {
      throw new ApiError(404, "NOT_FOUND", "Transfer not found.");
    }
    if (transfer.toSiteId !== params.siteId) {
      throw new ApiError(
        403,
        "SITE_FORBIDDEN",
        "Your role or site does not allow receiving this transfer."
      );
    }
    if (
      transfer.status === TransferStatus.RECEIVED ||
      transfer.status === TransferStatus.CLOSED ||
      transfer.status === TransferStatus.SHORT_OPEN
    ) {
      throw new ApiError(
        409,
        "ALREADY_RECEIVED",
        `Transfer ${transfer.transferNumber} has already been processed.`
      );
    }

    let shortfallTotal = 0;
    let totalReceivedUnits = 0;
    let requiresNote = false;
    const shortageMessages: string[] = [];

    for (const ti of transfer.items) {
      const input = params.items.find((i) => i.transferItemId === ti.id);
      if (!input || input.arrivedQty < 0) {
        throw new ApiError(400, "VALIDATION_ERROR", "Arrived quantity cannot be negative.");
      }
      if (input.arrivedQty > ti.sentQty) {
        throw new ApiError(
          400,
          "EXCEEDS_SENT",
          `${ti.medicine.name}: arrived (${input.arrivedQty}) cannot exceed sent (${ti.sentQty}).`
        );
      }

      const shortage = evaluateTransferShortage(ti.sentQty, input.arrivedQty);
      shortfallTotal += shortage.shortageQty;
      totalReceivedUnits += input.arrivedQty;
      if (shortage.requiresManagerNote) {
        requiresNote = true;
        shortageMessages.push(
          `${shortage.shortageQty} ${ti.medicine.name} short`
        );
      }
    }

    if (requiresNote && !params.managerNote?.trim()) {
      throw new ApiError(
        400,
        "MANAGER_NOTE_REQUIRED",
        "Shortage exceeds 2%. Manager's note is required before confirming receipt."
      );
    }

    for (const ti of transfer.items) {
      const input = params.items.find((i) => i.transferItemId === ti.id)!;
      const shortageQty = Math.max(0, ti.sentQty - input.arrivedQty);

      await tx.transferItem.update({
        where: { id: ti.id },
        data: {
          receivedQty: input.arrivedQty,
          shortfallQty: shortageQty,
        },
      });

      // Clear in-transit balance on source warehouse
      const srcBal = await tx.stockBalance.findUnique({
        where: {
          siteId_batchId: { siteId: transfer.fromSiteId, batchId: ti.batchId },
        },
      });
      if (srcBal) {
        await tx.stockBalance.update({
          where: { id: srcBal.id },
          data: {
            inTransitQty: Math.max(0, srcBal.inTransitQty - ti.sentQty),
          },
        });
      }

      // Add only actually received quantity to destination store
      if (input.arrivedQty > 0) {
        await applyStockDelta(tx, {
          siteId: transfer.toSiteId,
          medicineId: ti.medicineId,
          batchId: ti.batchId,
          delta: input.arrivedQty,
          movementType: MovementType.TRANSFER_IN,
          referenceType: "TRANSFER",
          referenceId: transfer.id,
          referenceNumber: transfer.transferNumber,
          reason:
            shortageQty > 0
              ? `Received with ${shortageQty} short (${params.managerNote?.trim() || "noted"})`
              : `Received from ${transfer.fromSite.name}`,
          createdById: params.userId,
        });
      }
    }

    const nextStatus =
      shortfallTotal > 0 ? TransferStatus.SHORT_OPEN : TransferStatus.RECEIVED;

    await tx.transfer.update({
      where: { id: transfer.id },
      data: {
        status: nextStatus,
        receivedAt: new Date(),
        receivedById: params.userId,
        managerNote: params.managerNote?.trim() || null,
        shortfallTotal,
      },
    });

    await writeAuditLog(tx, {
      userId: params.userId,
      siteId: transfer.toSiteId,
      action: "RECEIVE_TRANSFER",
      entityType: "Transfer",
      entityId: transfer.id,
      details: {
        transferNumber: transfer.transferNumber,
        totalReceivedUnits,
        shortfallTotal,
        status: nextStatus,
        managerNote: params.managerNote?.trim() || null,
      },
    });

    return {
      transferNumber: transfer.transferNumber,
      totalReceivedUnits,
      shortfallTotal,
      shortageSummary: shortageMessages.join(", "),
      status: nextStatus,
    };
  });
}

export async function decideCountItemTransaction(params: {
  userId: string;
  userRole: RoleCode;
  stockCountItemId: string;
  action: "APPROVE" | "RECOUNT";
  reason: string;
}) {
  if (!params.reason.trim()) {
    throw new ApiError(400, "REASON_REQUIRED", "A reason is required.");
  }

  return prisma.$transaction(async (tx) => {
    const item = await tx.stockCountItem.findUnique({
      where: { id: params.stockCountItemId },
      include: {
        stockCount: true,
        medicine: true,
        batch: true,
      },
    });

    if (!item) {
      throw new ApiError(404, "NOT_FOUND", "Stock count item not found.");
    }
    if (item.status !== StockCountItemStatus.PENDING) {
      throw new ApiError(409, "ALREADY_DECIDED", "This count line has already been reviewed.");
    }

    const expectedQty = item.expectedQty ?? 0;
    const countedQty = item.countedQty ?? 0;

    if (params.action === "APPROVE") {
      const allowed = canRoleApproveCountDifference(params.userRole, expectedQty, countedQty);
      if (!allowed) {
        throw new ApiError(
          403,
          "APPROVAL_LIMIT_EXCEEDED",
          "Difference exceeds store manager limit (1 unit or 0.5% of expected). Warehouse manager or administrator approval is required."
        );
      }

      const diff = countedQty - expectedQty;
      if (diff !== 0) {
        await applyStockDelta(tx, {
          siteId: item.stockCount.siteId,
          medicineId: item.medicineId,
          batchId: item.batchId,
          rackId: item.stockCount.rackId,
          delta: diff,
          movementType: MovementType.COUNT_ADJUSTMENT,
          referenceType: "STOCK_COUNT",
          referenceId: item.stockCountId,
          referenceNumber: item.stockCount.countNumber,
          reason: params.reason.trim(),
          createdById: params.userId,
        });
      }

      await tx.stockCountItem.update({
        where: { id: item.id },
        data: {
          status: StockCountItemStatus.APPROVED,
          reason: params.reason.trim(),
          approvedById: params.userId,
          approvedAt: new Date(),
        },
      });
    } else {
      await tx.stockCountItem.update({
        where: { id: item.id },
        data: {
          status: StockCountItemStatus.RECOUNT_REQUESTED,
          reason: params.reason.trim(),
          approvedById: params.userId,
          approvedAt: new Date(),
        },
      });
    }

    const remainingPending = await tx.stockCountItem.count({
      where: {
        stockCountId: item.stockCountId,
        status: StockCountItemStatus.PENDING,
      },
    });

    if (remainingPending === 0) {
      const anyRecount = await tx.stockCountItem.count({
        where: {
          stockCountId: item.stockCountId,
          status: StockCountItemStatus.RECOUNT_REQUESTED,
        },
      });
      await tx.stockCount.update({
        where: { id: item.stockCountId },
        data: {
          status:
            anyRecount > 0
              ? StockCountStatus.RECOUNT_REQUESTED
              : StockCountStatus.APPROVED,
          reviewedById: params.userId,
          reviewedAt: new Date(),
        },
      });
    }

    await writeAuditLog(tx, {
      userId: params.userId,
      siteId: item.stockCount.siteId,
      action: params.action === "APPROVE" ? "APPROVE_STOCK_COUNT" : "REQUEST_RECOUNT",
      entityType: "StockCountItem",
      entityId: item.id,
      details: {
        medicineName: item.medicine.name,
        batchNumber: item.batch.batchNumber,
        expectedQty,
        countedQty,
        reason: params.reason.trim(),
      },
    });

    return {
      medicineName: item.medicine.name,
      batchNumber: item.batch.batchNumber,
      expectedQty,
      countedQty,
      action: params.action,
      reason: params.reason.trim(),
    };
  });
}

export async function createStockAdjustmentTransaction(params: {
  userId: string;
  siteId: string;
  medicineId: string;
  batchId: string;
  quantityChange: number;
  reason: AdjustmentReason;
  note?: string;
  idempotencyKey?: string;
}) {
  if (params.quantityChange === 0) {
    throw new ApiError(400, "VALIDATION_ERROR", "Adjustment change cannot be zero.");
  }
  if (params.reason === AdjustmentReason.OTHER && !params.note?.trim()) {
    throw new ApiError(
      400,
      "NOTE_REQUIRED",
      "A note is required when reason is Other."
    );
  }

  return prisma.$transaction(async (tx) => {
    if (params.idempotencyKey) {
      const existing = await tx.stockAdjustment.findUnique({
        where: {
          organizationId_idempotencyKey: {
            organizationId: requireOrganizationId(),
            idempotencyKey: params.idempotencyKey,
          },
        },
      });
      if (existing) return existing;
    }

    const adjustmentNumber = await generateNextNumber("ADJ", () =>
      tx.stockAdjustment.count()
    );
    const requiresAdmin = requiresAdminForAdjustment(params.quantityChange);

    // Pending adjustments NEVER modify stock balances directly
    const created = await tx.stockAdjustment.create({
      data: {
        adjustmentNumber,
        siteId: params.siteId,
        medicineId: params.medicineId,
        batchId: params.batchId,
        quantityChange: params.quantityChange,
        reason: params.reason,
        note: params.note?.trim() || null,
        status: AdjustmentStatus.PENDING,
        requiresAdmin,
        requestedById: params.userId,
        idempotencyKey: params.idempotencyKey ?? null,
      },
    });

    await writeAuditLog(tx, {
      userId: params.userId,
      siteId: params.siteId,
      action: "CREATE_STOCK_ADJUSTMENT",
      entityType: "StockAdjustment",
      entityId: created.id,
      details: {
        adjustmentNumber,
        quantityChange: params.quantityChange,
        reason: params.reason,
        requiresAdmin,
      },
    });

    return created;
  });
}

export async function decideStockAdjustmentTransaction(params: {
  userId: string;
  userRole: RoleCode;
  adjustmentId: string;
  decision: ApprovalDecision;
  comment?: string;
}) {
  return prisma.$transaction(async (tx) => {
    const adj = await tx.stockAdjustment.findUnique({
      where: { id: params.adjustmentId },
      include: { medicine: true, batch: true },
    });
    if (!adj) {
      throw new ApiError(404, "NOT_FOUND", "Stock adjustment not found.");
    }
    if (adj.status !== AdjustmentStatus.PENDING) {
      throw new ApiError(409, "ALREADY_DECIDED", "Adjustment has already been decided.");
    }

    if (
      params.decision === ApprovalDecision.APPROVED &&
      !canRoleApproveAdjustment(params.userRole, adj.quantityChange)
    ) {
      throw new ApiError(
        403,
        "ADMIN_APPROVAL_REQUIRED",
        "Adjustments greater than 50 units require administrator approval."
      );
    }

    await tx.adjustmentApproval.create({
      data: {
        stockAdjustmentId: adj.id,
        decision: params.decision,
        comment: params.comment?.trim() || null,
        decidedById: params.userId,
      },
    });

    if (params.decision === ApprovalDecision.APPROVED) {
      await applyStockDelta(tx, {
        siteId: adj.siteId,
        medicineId: adj.medicineId,
        batchId: adj.batchId,
        delta: adj.quantityChange,
        movementType: MovementType.ADJUSTMENT,
        referenceType: "STOCK_ADJUSTMENT",
        referenceId: adj.id,
        referenceNumber: adj.adjustmentNumber,
        reason: `${adj.reason}${adj.note ? `: ${adj.note}` : ""}`,
        createdById: params.userId,
      });
    }

    const updated = await tx.stockAdjustment.update({
      where: { id: adj.id },
      data: {
        status:
          params.decision === ApprovalDecision.APPROVED
            ? AdjustmentStatus.APPROVED
            : AdjustmentStatus.REJECTED,
      },
    });

    await writeAuditLog(tx, {
      userId: params.userId,
      siteId: adj.siteId,
      action:
        params.decision === ApprovalDecision.APPROVED
          ? "APPROVE_STOCK_ADJUSTMENT"
          : "REJECT_STOCK_ADJUSTMENT",
      entityType: "StockAdjustment",
      entityId: adj.id,
      details: {
        adjustmentNumber: adj.adjustmentNumber,
        quantityChange: adj.quantityChange,
        decision: params.decision,
        comment: params.comment ?? null,
      },
    });

    return updated;
  });
}

export async function reverseMovementTransaction(params: {
  userId: string;
  movementId: string;
  reason: string;
}) {
  if (!params.reason.trim()) {
    throw new ApiError(400, "REASON_REQUIRED", "A reason is required to reverse an entry.");
  }

  return prisma.$transaction(async (tx) => {
    const original = await tx.stockMovement.findUnique({
      where: { id: params.movementId },
      include: { reversalOf: true, medicine: true, batch: true },
    });
    if (!original) {
      throw new ApiError(404, "NOT_FOUND", "Stock movement entry not found.");
    }
    if (original.reversalOf) {
      throw new ApiError(409, "ALREADY_REVERSED", "This movement has already been reversed.");
    }
    if (original.movementType === MovementType.REVERSAL) {
      throw new ApiError(400, "CANNOT_REVERSE_REVERSAL", "Cannot reverse a reversing entry.");
    }

    const { movement } = await applyStockDelta(tx, {
      siteId: original.siteId,
      medicineId: original.medicineId,
      batchId: original.batchId,
      delta: -original.quantityChange,
      movementType: MovementType.REVERSAL,
      referenceType: "REVERSAL",
      referenceId: original.id,
      referenceNumber: original.referenceNumber || original.id.slice(0, 8),
      reason: `Reversal of ${original.movementType}: ${params.reason.trim()}`,
      reversedMovementId: original.id,
      createdById: params.userId,
    });

    await writeAuditLog(tx, {
      userId: params.userId,
      siteId: original.siteId,
      action: "REVERSE_STOCK_MOVEMENT",
      entityType: "StockMovement",
      entityId: original.id,
      details: {
        originalMovementId: original.id,
        reversalMovementId: movement.id,
        deltaReversed: -original.quantityChange,
        reason: params.reason.trim(),
      },
    });

    return movement;
  });
}

export async function putBatchesOnReturnTransaction(params: {
  userId: string;
  supplierId: string;
  items: { siteId: string; batchId: string }[];
  idempotencyKey?: string;
}) {
  if (params.items.length === 0) {
    throw new ApiError(400, "VALIDATION_ERROR", "Select at least one batch to put on return.");
  }

  return prisma.$transaction(async (tx) => {
    if (params.idempotencyKey) {
      const existing = await tx.supplierReturn.findUnique({
        where: {
          organizationId_idempotencyKey: {
            organizationId: requireOrganizationId(),
            idempotencyKey: params.idempotencyKey,
          },
        },
      });
      if (existing) return existing;
    }

    const returnNumber = await generateNextNumber("RET", () =>
      tx.supplierReturn.count()
    );

    let totalCost = 0;
    const itemCreates: {
      siteId: string;
      medicineId: string;
      batchId: string;
      quantity: number;
      cost: number;
    }[] = [];

    for (const entry of params.items) {
      const bal = await tx.stockBalance.findUnique({
        where: {
          siteId_batchId: { siteId: entry.siteId, batchId: entry.batchId },
        },
        include: { batch: true },
      });
      if (!bal || bal.quantity <= 0) continue;

      const lineCost = Number(bal.batch.costPerUnit) * bal.quantity;
      totalCost += lineCost;

      await tx.batch.update({
        where: { id: bal.batchId },
        data: { returnBlocked: true },
      });

      itemCreates.push({
        siteId: entry.siteId,
        medicineId: bal.batch.medicineId,
        batchId: bal.batchId,
        quantity: bal.quantity,
        cost: Number(lineCost.toFixed(2)),
      });
    }

    if (itemCreates.length === 0) {
      throw new ApiError(400, "NO_STOCK", "Selected batches have zero available stock.");
    }

    const created = await tx.supplierReturn.create({
      data: {
        returnNumber,
        supplierId: params.supplierId,
        status: SupplierReturnStatus.ON_RETURN,
        totalCost: Number(totalCost.toFixed(2)),
        preparedById: params.userId,
        idempotencyKey: params.idempotencyKey ?? null,
        items: { create: itemCreates },
      },
      include: { items: true, supplier: true },
    });

    await writeAuditLog(tx, {
      userId: params.userId,
      action: "PUT_ON_RETURN",
      entityType: "SupplierReturn",
      entityId: created.id,
      details: {
        returnNumber,
        supplierId: params.supplierId,
        totalCost: created.totalCost,
        itemCount: itemCreates.length,
      },
    });

    return created;
  });
}

export async function confirmSupplierReturnTransaction(params: {
  userId: string;
  supplierReturnId: string;
}) {
  return prisma.$transaction(async (tx) => {
    const sr = await tx.supplierReturn.findUnique({
      where: { id: params.supplierReturnId },
      include: { items: true, supplier: true },
    });
    if (!sr) {
      throw new ApiError(404, "NOT_FOUND", "Supplier return record not found.");
    }
    if (sr.status === SupplierReturnStatus.CONFIRMED_RETURNED) {
      throw new ApiError(409, "ALREADY_CONFIRMED", "Return has already been confirmed.");
    }

    for (const item of sr.items) {
      const bal = await tx.stockBalance.findUnique({
        where: {
          siteId_batchId: { siteId: item.siteId, batchId: item.batchId },
        },
      });
      const deductQty = Math.min(item.quantity, bal?.quantity ?? 0);
      if (deductQty > 0) {
        await applyStockDelta(tx, {
          siteId: item.siteId,
          medicineId: item.medicineId,
          batchId: item.batchId,
          delta: -deductQty,
          movementType: MovementType.RETURN_OUT,
          referenceType: "SUPPLIER_RETURN",
          referenceId: sr.id,
          referenceNumber: sr.returnNumber,
          reason: `Returned to ${sr.supplier.name}`,
          createdById: params.userId,
        });
      }
    }

    const updated = await tx.supplierReturn.update({
      where: { id: sr.id },
      data: {
        status: SupplierReturnStatus.CONFIRMED_RETURNED,
        approvedById: params.userId,
        confirmedAt: new Date(),
      },
    });

    await writeAuditLog(tx, {
      userId: params.userId,
      action: "CONFIRM_SUPPLIER_RETURN",
      entityType: "SupplierReturn",
      entityId: sr.id,
      details: {
        returnNumber: sr.returnNumber,
        totalCost: sr.totalCost,
      },
    });

    return updated;
  });
}
