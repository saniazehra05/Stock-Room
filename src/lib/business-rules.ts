import { RoleCode } from "@prisma/client";

export const BUSINESS_THRESHOLDS = {
  DEFAULT_RETURN_WINDOW_DAYS: 60,
  DELIVERY_SHORTAGE_NOTE_THRESHOLD_PCT: 2,
  ADJUSTMENT_ADMIN_THRESHOLD_UNITS: 50,
  STORE_MANAGER_COUNT_APPROVAL_MIN_UNITS: 1,
  STORE_MANAGER_COUNT_APPROVAL_PCT: 0.005,
  LOGIN_RATE_LIMIT_MAX_ATTEMPTS: 10,
  LOGIN_RATE_LIMIT_WINDOW_MINUTES: 15,
  SESSION_TTL_HOURS: 12,
} as const;

export interface FefoBatchCandidate {
  batchId: string;
  batchNumber: string;
  expiryDate: Date;
  rackCode: string | null;
  availableQty: number;
  returnBlocked: boolean;
}

export interface FefoAllocation {
  batchId: string;
  batchNumber: string;
  expiryDate: Date;
  rackCode: string | null;
  takeQty: number;
  availableQty: number;
  isEarliest: boolean;
}

export function allocateFefoBatches(
  candidates: FefoBatchCandidate[],
  requestedQty: number
): {
  allocations: FefoAllocation[];
  totalAllocated: number;
  shortfall: number;
} {
  if (requestedQty <= 0) {
    return { allocations: [], totalAllocated: 0, shortfall: 0 };
  }

  const eligible = candidates
    .filter((b) => !b.returnBlocked && b.availableQty > 0)
    .sort((a, b) => {
      const timeDiff = a.expiryDate.getTime() - b.expiryDate.getTime();
      if (timeDiff !== 0) return timeDiff;
      return a.batchNumber.localeCompare(b.batchNumber);
    });

  let remaining = requestedQty;
  const allocations: FefoAllocation[] = [];

  for (let i = 0; i < eligible.length && remaining > 0; i++) {
    const batch = eligible[i];
    const takeQty = Math.min(batch.availableQty, remaining);
    allocations.push({
      batchId: batch.batchId,
      batchNumber: batch.batchNumber,
      expiryDate: batch.expiryDate,
      rackCode: batch.rackCode,
      takeQty,
      availableQty: batch.availableQty,
      isEarliest: i === 0,
    });
    remaining -= takeQty;
  }

  return {
    allocations,
    totalAllocated: requestedQty - remaining,
    shortfall: remaining,
  };
}

export function getStoreManagerCountApprovalLimit(expectedQty: number): number {
  return Math.max(
    BUSINESS_THRESHOLDS.STORE_MANAGER_COUNT_APPROVAL_MIN_UNITS,
    expectedQty * BUSINESS_THRESHOLDS.STORE_MANAGER_COUNT_APPROVAL_PCT
  );
}

export function canStoreManagerApproveCountDifference(
  expectedQty: number,
  countedQty: number
): boolean {
  const diff = Math.abs(countedQty - expectedQty);
  return diff <= getStoreManagerCountApprovalLimit(expectedQty);
}

export function canRoleApproveCountDifference(
  role: RoleCode,
  expectedQty: number,
  countedQty: number
): boolean {
  if (role === RoleCode.ADMINISTRATOR || role === RoleCode.WAREHOUSE_MANAGER) {
    return true;
  }
  if (role === RoleCode.STORE_MANAGER) {
    return canStoreManagerApproveCountDifference(expectedQty, countedQty);
  }
  return false;
}

export function requiresAdminForAdjustment(quantityChange: number): boolean {
  return Math.abs(quantityChange) > BUSINESS_THRESHOLDS.ADJUSTMENT_ADMIN_THRESHOLD_UNITS;
}

export function canRoleApproveAdjustment(
  role: RoleCode,
  quantityChange: number
): boolean {
  if (role === RoleCode.ADMINISTRATOR) return true;
  if (requiresAdminForAdjustment(quantityChange)) return false;
  return role === RoleCode.WAREHOUSE_MANAGER || role === RoleCode.STORE_MANAGER;
}

export function evaluateTransferShortage(sentQty: number, receivedQty: number): {
  shortageQty: number;
  shortagePct: number;
  requiresManagerNote: boolean;
} {
  const shortageQty = Math.max(0, sentQty - receivedQty);
  const shortagePct = sentQty > 0 ? Number(((shortageQty / sentQty) * 100).toFixed(2)) : 0;
  return {
    shortageQty,
    shortagePct,
    requiresManagerNote:
      shortagePct > BUSINESS_THRESHOLDS.DELIVERY_SHORTAGE_NOTE_THRESHOLD_PCT,
  };
}

export function isExpiringWithinWindow(
  expiryDate: Date,
  asOnDate: Date,
  windowDays: number = BUSINESS_THRESHOLDS.DEFAULT_RETURN_WINDOW_DAYS
): boolean {
  const msPerDay = 24 * 60 * 60 * 1000;
  const start = new Date(
    Date.UTC(asOnDate.getUTCFullYear(), asOnDate.getUTCMonth(), asOnDate.getUTCDate())
  );
  const end = new Date(start.getTime() + windowDays * msPerDay);
  const exp = new Date(
    Date.UTC(expiryDate.getUTCFullYear(), expiryDate.getUTCMonth(), expiryDate.getUTCDate())
  );
  return exp <= end;
}

export function validateNewPassword(
  password: string,
  confirmPassword: string,
  fullName: string,
  username: string
): { valid: boolean; error?: string } {
  if (password !== confirmPassword) {
    return { valid: false, error: "Passwords do not match." };
  }
  if (password.length < 8) {
    return { valid: false, error: "Password must be at least 8 characters long." };
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9!@#$%^&*()_+\-=\[\]{};':"\\|,.<>/?]/.test(password)) {
    return {
      valid: false,
      error: "Password must include letters and at least one number or symbol.",
    };
  }
  const lower = password.toLowerCase();
  if (username && lower.includes(username.toLowerCase())) {
    return { valid: false, error: "Do not use your username in your password." };
  }
  const nameParts = fullName
    .toLowerCase()
    .split(/\s+/)
    .filter((p) => p.length >= 3);
  for (const part of nameParts) {
    if (lower.includes(part)) {
      return { valid: false, error: "Do not use your name in your password." };
    }
  }
  if (/^\+?\d{7,15}$/.test(password.replace(/[\s-]/g, ""))) {
    return { valid: false, error: "Do not use a phone number as your password." };
  }
  return { valid: true };
}
