"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { RoleCode } from "@prisma/client";
import {
  Banner,
  Button,
  FieldLabel,
  Input,
  PageHeader,
  Select,
  SkeletonRows,
  StateCard,
  TableCard,
} from "@/components/ui/primitives";
import { apiFetch, ClientApiError } from "@/lib/client-api";
import { formatDateShort } from "@/lib/format";
import {
  ConcurrencyConflictView,
  ConnectionLostView,
} from "@/components/ui/StateViews";

interface MedOption {
  id: string;
  name: string;
  unitLabel: string;
  schedule: "NONE" | "H";
}

interface BatchInfo {
  batchId: string;
  batchNumber: string;
  expiryDate: string;
  rackCode: string;
  availableQty: number;
  returnBlocked: boolean;
  version: number;
}

interface AllocationRow {
  batchId: string;
  batchNumber: string;
  expiryDate: string;
  rackCode: string | null;
  takeQty: number;
  isEarliest: boolean;
}

export function IssueMedicineClient({
  userRole,
  siteId,
}: {
  userRole: RoleCode;
  siteId: string;
}) {
  const [medicines, setMedicines] = useState<MedOption[]>([]);
  const [selectedMedId, setSelectedMedId] = useState("");
  const [quantity, setQuantity] = useState(10);
  const [batches, setBatches] = useState<BatchInfo[]>([]);
  const [allocations, setAllocations] = useState<AllocationRow[]>([]);
  const [shortfall, setShortfall] = useState(0);
  const [loading, setLoading] = useState(true);

  // Schedule H prescription fields
  const [doctorName, setDoctorName] = useState("");
  const [registrationNumber, setRegistrationNumber] = useState("");
  const [prescriptionDate, setPrescriptionDate] = useState("2026-12-16");

  // Use another batch override state
  const [view, setView] = useState<
    "FORM" | "OVERRIDE" | "CONFIRM" | "SUCCESS" | "CONFLICT" | "CONNECTION_LOST"
  >("FORM");
  const [overrideBatchId, setOverrideBatchId] = useState("");
  const [overrideReason, setOverrideReason] = useState("");
  const [manualOverride, setManualOverride] = useState<{
    batchId: string;
    reason: string;
  } | null>(null);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [issueResult, setIssueResult] = useState<{
    totalQuantity: number;
    unitLabel: string;
    schedule: string;
    batches: { batchNumber: string; quantity: number }[];
  } | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState(() => `iss-${Date.now()}`);

  const loadBatches = useCallback(
    async (medId: string, qty: number) => {
      setLoading(true);
      try {
        const res = await apiFetch<{
          medicines: MedOption[];
          batches: BatchInfo[];
          allocations: AllocationRow[];
          shortfall: number;
        }>(
          `/api/movement/issue?siteId=${siteId}&medicineId=${medId}&quantity=${qty}`
        );
        setMedicines(res.medicines);
        const targetMed =
          medId ||
          res.medicines.find((m) => m.name.includes("Amoxicillin"))?.id ||
          res.medicines[0]?.id ||
          "";
        if (!medId && targetMed) {
          setSelectedMedId(targetMed);
          const second = await apiFetch<{
            batches: BatchInfo[];
            allocations: AllocationRow[];
            shortfall: number;
          }>(
            `/api/movement/issue?siteId=${siteId}&medicineId=${targetMed}&quantity=${qty}`
          );
          setBatches(second.batches);
          setAllocations(second.allocations);
          setShortfall(second.shortfall);
        } else {
          setBatches(res.batches);
          setAllocations(res.allocations);
          setShortfall(res.shortfall);
        }
      } catch (err) {
        if (err instanceof ClientApiError && err.isConnectionLost) {
          setView("CONNECTION_LOST");
        }
      } finally {
        setLoading(false);
      }
    },
    [siteId]
  );

  useEffect(() => {
    loadBatches(selectedMedId, quantity);
  }, [selectedMedId, quantity, loadBatches]);

  const currentMed = medicines.find((m) => m.id === selectedMedId);
  const isScheduleH = currentMed?.schedule === "H";
  const isStoreStaffBlocked =
    isScheduleH && userRole === RoleCode.STORE_STAFF;

  const activeAllocations: AllocationRow[] = manualOverride
    ? (() => {
        const b = batches.find((x) => x.batchId === manualOverride.batchId);
        if (!b) return allocations;
        return [
          {
            batchId: b.batchId,
            batchNumber: b.batchNumber,
            expiryDate: b.expiryDate,
            rackCode: b.rackCode,
            takeQty: quantity,
            isEarliest: false,
          },
        ];
      })()
    : allocations;

  const handleConfirmOpen = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (isStoreStaffBlocked) return;
    if (quantity <= 0) {
      setErrorMsg("Enter a valid quantity.");
      return;
    }
    if (isScheduleH) {
      if (!doctorName.trim() || !registrationNumber.trim() || !prescriptionDate.trim()) {
        setErrorMsg(
          "Doctor's name, registration number, and prescription date are required for Schedule H medicines."
        );
        return;
      }
    }
    if (activeAllocations.length === 0 || (!manualOverride && shortfall > 0)) {
      setErrorMsg("Insufficient unblocked stock available for this quantity.");
      return;
    }
    setView("CONFIRM");
  };

  const handleIssueSubmit = async () => {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const selectedLines = activeAllocations.map((a) => ({
        batchId: a.batchId,
        quantity: a.takeQty,
        expectedVersion: batches.find((b) => b.batchId === a.batchId)?.version,
      }));

      const res = await apiFetch<{
        result: {
          totalQuantity: number;
          unitLabel: string;
          schedule: string;
          batches: { batchNumber: string; quantity: number }[];
        };
      }>("/api/movement/issue", {
        method: "POST",
        body: JSON.stringify({
          siteId,
          medicineId: selectedMedId,
          quantity,
          selectedLines,
          overrideReason: manualOverride?.reason,
          prescription: isScheduleH
            ? { doctorName, registrationNumber, prescriptionDate }
            : undefined,
          idempotencyKey,
        }),
      });

      setIssueResult(res.result);
      setView("SUCCESS");
    } catch (err) {
      if (err instanceof ClientApiError) {
        if (err.isConnectionLost) {
          setView("CONNECTION_LOST");
        } else if (err.code === "CONCURRENCY_CONFLICT") {
          setView("CONFLICT");
        } else {
          setErrorMsg(err.message);
          setView("FORM");
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (view === "CONNECTION_LOST") {
    return (
      <ConnectionLostView
        pageTitle="Issue medicine"
        onRetry={() => {
          setView("FORM");
          loadBatches(selectedMedId, quantity);
        }}
      />
    );
  }

  if (view === "CONFLICT") {
    return (
      <ConcurrencyConflictView
        pageTitle="Issue medicine"
        onShowNewFigures={() => {
          setManualOverride(null);
          setView("FORM");
          loadBatches(selectedMedId, quantity);
        }}
      />
    );
  }

  if (view === "SUCCESS" && issueResult) {
    const batchSummary = issueResult.batches
      .map((b) => `${b.quantity} from batch ${b.batchNumber}`)
      .join(" and ");
    return (
      <div>
        <PageHeader title="Issue medicine" />
        <StateCard
          variant="success"
          title={`${issueResult.totalQuantity} ${issueResult.unitLabel} issued`}
          description={`${batchSummary}.${
            issueResult.schedule === "H" ? " Added to the Schedule H register." : ""
          }`}
          actions={
            <>
              <Button
                onClick={() => {
                  setManualOverride(null);
                  setDoctorName("");
                  setRegistrationNumber("");
                  setIdempotencyKey(`iss-${Date.now()}`);
                  setView("FORM");
                  loadBatches(selectedMedId, quantity);
                }}
              >
                Issue another
              </Button>
              {userRole === RoleCode.PHARMACIST && (
                <Link href="/control/schedule-h">
                  <Button variant="outline">View register</Button>
                </Link>
              )}
            </>
          }
        />
      </div>
    );
  }

  if (view === "CONFIRM") {
    const summaryText = activeAllocations
      .map((a) => `${a.takeQty} from ${a.batchNumber}`)
      .join(", ");
    return (
      <div>
        <PageHeader title="Issue medicine" />
        <StateCard
          variant="confirm"
          title={`Issue ${quantity} ${currentMed?.unitLabel ?? "units"}?`}
          description={`${currentMed?.name}: ${summaryText}. A mistake is corrected by a reversing entry, not by editing.`}
          actions={
            <>
              <Button onClick={handleIssueSubmit} disabled={submitting}>
                {submitting ? "Issuing..." : "Yes, issue"}
              </Button>
              <Button
                variant="outline"
                onClick={() => setView("FORM")}
                disabled={submitting}
              >
                Go back
              </Button>
            </>
          }
        />
      </div>
    );
  }

  if (view === "OVERRIDE") {
    const unblocked = batches.filter((b) => !b.returnBlocked && b.availableQty > 0);
    const chosenId = overrideBatchId || unblocked[1]?.batchId || unblocked[0]?.batchId || "";
    const chosenBatch = unblocked.find((b) => b.batchId === chosenId);

    return (
      <div>
        <PageHeader
          title="Use another batch"
          subtitle="One line only. This is recorded."
        />

        <TableCard className="mb-5">
          <table className="w-full border-collapse text-left text-[13.5px]">
            <thead>
              <tr className="border-b border-[#D8DEDF] bg-[#F0F2F4] text-[12px] font-medium text-[#68747A]">
                <th className="px-4 py-3">Batch</th>
                <th className="px-4 py-3">Expiry</th>
                <th className="px-4 py-3">In stock</th>
                <th className="px-4 py-3">Choice</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6EAEB]">
              {unblocked.map((b, idx) => {
                const isSelected = b.batchId === chosenId;
                return (
                  <tr
                    key={b.batchId}
                    onClick={() => setOverrideBatchId(b.batchId)}
                    className="cursor-pointer hover:bg-[#FAFBFB]"
                  >
                    <td className="px-4 py-3">{b.batchNumber}</td>
                    <td className="px-4 py-3">{formatDateShort(b.expiryDate)}</td>
                    <td className="px-4 py-3 tabular-nums">{b.availableQty}</td>
                    <td className="px-4 py-3">
                      {isSelected ? (
                        <span className="font-bold text-[#20272B]">Selected</span>
                      ) : idx === 0 ? (
                        "Suggested"
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableCard>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!overrideReason.trim() || !chosenBatch) return;
            if (chosenBatch.availableQty < quantity) {
              setErrorMsg(
                `Batch ${chosenBatch.batchNumber} only has ${chosenBatch.availableQty} units in stock.`
              );
              return;
            }
            setManualOverride({ batchId: chosenBatch.batchId, reason: overrideReason.trim() });
            setErrorMsg(null);
            setView("FORM");
          }}
          className="space-y-4"
        >
          {errorMsg && <Banner tone="danger">{errorMsg}</Banner>}
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-full max-w-sm">
              <FieldLabel htmlFor="override-reason">Reason (required)</FieldLabel>
              <Input
                id="override-reason"
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder="e.g. Outer carton damaged"
                required
              />
            </div>
            <Button type="submit">
              Use batch {chosenBatch?.batchNumber ?? ""}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setErrorMsg(null);
                setView("FORM");
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Issue medicine"
        subtitle={
          userRole === RoleCode.STORE_STAFF
            ? "Counter staff view"
            : "Earliest expiry is picked for you"
        }
      />

      <form onSubmit={handleConfirmOpen} className="space-y-5">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-[2fr_1fr]">
          <div>
            <FieldLabel htmlFor="issue-medicine">Medicine</FieldLabel>
            <Select
              id="issue-medicine"
              value={selectedMedId}
              onChange={(e) => {
                setSelectedMedId(e.target.value);
                setManualOverride(null);
                setErrorMsg(null);
              }}
            >
              {medicines.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <FieldLabel htmlFor="issue-qty">
              How many {currentMed?.unitLabel ?? "units"}
            </FieldLabel>
            <Input
              id="issue-qty"
              type="number"
              min={1}
              value={quantity}
              onChange={(e) => {
                setQuantity(Number(e.target.value) || 0);
                setManualOverride(null);
              }}
            />
          </div>
        </div>

        {isStoreStaffBlocked ? (
          <Banner tone="accent-danger">
            Schedule H medicine. Please call the pharmacist. You cannot issue it.
          </Banner>
        ) : (
          <>
            {isScheduleH && (
              <>
                <Banner tone="warning">
                  Schedule H medicine: prescription details needed. Only a pharmacist can issue it.
                </Banner>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  <div>
                    <FieldLabel htmlFor="rx-doctor">Doctor&apos;s name</FieldLabel>
                    <Input
                      id="rx-doctor"
                      value={doctorName}
                      onChange={(e) => setDoctorName(e.target.value)}
                      placeholder="Dr. Sample"
                      required
                    />
                  </div>
                  <div>
                    <FieldLabel htmlFor="rx-reg">Registration number</FieldLabel>
                    <Input
                      id="rx-reg"
                      value={registrationNumber}
                      onChange={(e) => setRegistrationNumber(e.target.value)}
                      placeholder="MH-00000"
                      required
                    />
                  </div>
                  <div>
                    <FieldLabel htmlFor="rx-date">Prescription date</FieldLabel>
                    <Input
                      id="rx-date"
                      type="date"
                      value={prescriptionDate}
                      onChange={(e) => setPrescriptionDate(e.target.value)}
                      required
                    />
                  </div>
                </div>
              </>
            )}

            {errorMsg && <Banner tone="danger">{errorMsg}</Banner>}

            {loading ? (
              <SkeletonRows count={2} />
            ) : (
              <TableCard>
                <table className="w-full border-collapse text-left text-[13.5px]">
                  <thead>
                    <tr className="border-b border-[#D8DEDF] bg-[#F0F2F4] text-[12px] font-medium text-[#68747A]">
                      <th className="px-4 py-3">Take from batch</th>
                      <th className="px-4 py-3">Expiry</th>
                      <th className="px-4 py-3">Rack</th>
                      <th className="px-4 py-3">Take</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6EAEB]">
                    {activeAllocations.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-4 text-[#68747A]">
                          No unblocked stock available at this site.
                        </td>
                      </tr>
                    ) : (
                      activeAllocations.map((a) => (
                        <tr key={a.batchId}>
                          <td className="px-4 py-3 text-[#20272B]">
                            {a.batchNumber}
                            {a.isEarliest ? " (use first)" : ""}
                          </td>
                          <td className="px-4 py-3 text-[#20272B]">
                            {formatDateShort(a.expiryDate)}
                          </td>
                          <td className="px-4 py-3 text-[#20272B]">
                            {a.rackCode || "—"}
                          </td>
                          <td className="px-4 py-3 tabular-nums text-[#20272B]">
                            {a.takeQty}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </TableCard>
            )}

            {manualOverride && (
              <Banner tone="accent-warning">
                Alternative batch selected. Reason: {manualOverride.reason}
              </Banner>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" disabled={loading || activeAllocations.length === 0}>
                Issue {quantity}
              </Button>
              {userRole === RoleCode.PHARMACIST && batches.length > 1 && (
                <Button
                  type="button"
                  variant="outline-primary"
                  onClick={() => {
                    setErrorMsg(null);
                    setView("OVERRIDE");
                  }}
                >
                  Use another batch
                </Button>
              )}
            </div>
          </>
        )}
      </form>
    </div>
  );
}
