import { describe, expect, it } from "vitest";
import { RoleCode } from "@prisma/client";
import {
  allocateFefoBatches,
  canRoleApproveAdjustment,
  canRoleApproveCountDifference,
  canStoreManagerApproveCountDifference,
  evaluateTransferShortage,
  isExpiringWithinWindow,
  requiresAdminForAdjustment,
  validateNewPassword,
} from "@/lib/business-rules";
import { getNavigationForRole, hasPermission } from "@/lib/rbac";

describe("FEFO batch allocation", () => {
  it("picks earliest expiry first and skips return-blocked batches", () => {
    const res = allocateFefoBatches(
      [
        {
          batchId: "b2",
          batchNumber: "A145",
          expiryDate: new Date("2027-09-30"),
          rackCode: "R5",
          availableQty: 300,
          returnBlocked: false,
        },
        {
          batchId: "b-blocked",
          batchNumber: "A099",
          expiryDate: new Date("2026-12-20"),
          rackCode: "R1",
          availableQty: 50,
          returnBlocked: true,
        },
        {
          batchId: "b1",
          batchNumber: "A101",
          expiryDate: new Date("2027-01-31"),
          rackCode: "R2",
          availableQty: 6,
          returnBlocked: false,
        },
      ],
      10
    );

    expect(res.shortfall).toBe(0);
    expect(res.totalAllocated).toBe(10);
    expect(res.allocations).toEqual([
      expect.objectContaining({ batchNumber: "A101", takeQty: 6, isEarliest: true }),
      expect.objectContaining({ batchNumber: "A145", takeQty: 4, isEarliest: false }),
    ]);
  });
});

describe("Count approval threshold (1 unit or 0.5%)", () => {
  it("allows store manager to approve 2 short out of 500 (0.5% = 2.5)", () => {
    expect(canStoreManagerApproveCountDifference(500, 498)).toBe(true);
  });

  it("blocks store manager from approving 2 short out of 90 (limit = 1)", () => {
    expect(canStoreManagerApproveCountDifference(90, 88)).toBe(false);
    expect(canRoleApproveCountDifference(RoleCode.STORE_MANAGER, 90, 88)).toBe(false);
    expect(canRoleApproveCountDifference(RoleCode.WAREHOUSE_MANAGER, 90, 88)).toBe(true);
    expect(canRoleApproveCountDifference(RoleCode.ADMINISTRATOR, 90, 88)).toBe(true);
  });
});

describe("Delivery shortage > 2% rule", () => {
  it("requires manager note when shortage exceeds 2%", () => {
    const res = evaluateTransferShortage(200, 190);
    expect(res.shortageQty).toBe(10);
    expect(res.shortagePct).toBe(5);
    expect(res.requiresManagerNote).toBe(true);
  });

  it("does not require manager note at or below 2%", () => {
    const res = evaluateTransferShortage(200, 196);
    expect(res.shortageQty).toBe(4);
    expect(res.shortagePct).toBe(2);
    expect(res.requiresManagerNote).toBe(false);
  });
});

describe("Manual adjustment > 50 units admin rule", () => {
  it("requires administrator approval when absolute change exceeds 50 units", () => {
    expect(requiresAdminForAdjustment(-60)).toBe(true);
    expect(requiresAdminForAdjustment(50)).toBe(false);
    expect(canRoleApproveAdjustment(RoleCode.STORE_MANAGER, -60)).toBe(false);
    expect(canRoleApproveAdjustment(RoleCode.ADMINISTRATOR, -60)).toBe(true);
  });
});

describe("Supplier return window & password validation", () => {
  it("detects batches expiring within supplier return window", () => {
    const asOn = new Date("2026-12-16");
    expect(isExpiringWithinWindow(new Date("2027-01-31"), asOn, 60)).toBe(true);
    expect(isExpiringWithinWindow(new Date("2027-06-30"), asOn, 60)).toBe(false);
  });

  it("rejects weak or personal-info passwords", () => {
    expect(validateNewPassword("short", "short", "Meera Kulkarni", "meera").valid).toBe(
      false
    );
    expect(
      validateNewPassword("Meera#2026", "Meera#2026", "Meera Kulkarni", "meera").valid
    ).toBe(false);
    expect(
      validateNewPassword("9876543210", "9876543210", "Meera Kulkarni", "meera").valid
    ).toBe(false);
    expect(
      validateNewPassword("GreenKettle#99", "GreenKettle#99", "Meera Kulkarni", "meera")
        .valid
    ).toBe(true);
  });
});

describe("RBAC permissions and navigation", () => {
  it("restricts Store Staff from Schedule H and Setup", () => {
    expect(hasPermission(RoleCode.STORE_STAFF, "issue:schedule_h")).toBe(false);
    expect(hasPermission(RoleCode.STORE_STAFF, "users:manage")).toBe(false);
    expect(hasPermission(RoleCode.PHARMACIST, "issue:schedule_h")).toBe(true);

    const staffNav = getNavigationForRole(RoleCode.STORE_STAFF);
    expect(staffNav.sections.map((s) => s.key)).toEqual(["stock", "movement", "control"]);
    expect(staffNav.items.map((i) => i.id)).toEqual([
      "find-stock",
      "issue",
      "requests",
      "count",
    ]);
  });
});
