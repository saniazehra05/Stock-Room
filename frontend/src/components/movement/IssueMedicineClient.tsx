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
  const [allocations, setAllocations] = useState<AllocationRow[]>([]);
  const [shortfall, setShortfall] = useState(0);
  const [loading, setLoading] = useState(true);

  // Schedule H prescription fields
  const [doctorName, setDoctorName] = useState("");
  const [registrationNumber, setRegistrationNumber] = useState("");
  const [prescriptionDate, setPrescriptionDate] = useState("2026-12-16");

  const [view, setView] = useState<
    "FORM" | "CONFIRM" | "SUCCESS" | "CONFLICT" | "CONNECTION_LOST"
  >("FORM");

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
            allocations: AllocationRow[];
            shortfall: number;
          }>(
            `/api/movement/issue?siteId=${siteId}&medicineId=${targetMed}&quantity=${qty}`
          );
          setAllocations(second.allocations);
          setShortfall(second.shortfall);
        } else {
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
    if (allocations.length === 0 || shortfall > 0) {
      setErrorMsg("Insufficient unblocked stock available for this quantity.");
      return;
    }
    setView("CONFIRM");
  };

  const handleIssueSubmit = async () => {
    setSubmitting(true);
    setErrorMsg(null);
    try {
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
    const summaryText = allocations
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
              onChange={(e) => setQuantity(Number(e.target.value) || 0)}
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
                      <th className="px-4 py-3">FEFO batch (oldest expiry first)</th>
                      <th className="px-4 py-3">Expiry</th>
                      <th className="px-4 py-3">Rack</th>
                      <th className="px-4 py-3">Take</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6EAEB]">
                    {allocations.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-4 text-[#68747A]">
                          No unblocked stock available at this site.
                        </td>
                      </tr>
                    ) : (
                      allocations.map((a) => (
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

            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" disabled={loading || allocations.length === 0 || shortfall > 0}>
                Issue {quantity}
              </Button>
            </div>
          </>
        )}
      </form>
    </div>
  );
}
