"use client";

import React, { useRef, useState } from "react";
import {
  Banner,
  Button,
  FieldLabel,
  Input,
  PageHeader,
  StatusBadge,
  TableCard,
} from "@/components/ui/primitives";
import { apiFetch, ClientApiError } from "@/lib/client-api";
import { formatNumber } from "@/lib/format";
import { useToast } from "@/components/ui/ToastProvider";

interface CheckedImportJob {
  id: string;
  filename: string;
  totalRows: number;
  loadedAsIs: number;
  loadedWithCorrection: number;
  rejectedRows: number;
  status: "CHECKED" | "COMMITTED";
  rows: {
    id: string;
    rowNumber: number;
    medicineName: string;
    status: "AS_IS" | "CORRECTED" | "REJECTED";
    proposedCorrection: string | null;
    checkNote: string | null;
    rejectionReason: string | null;
  }[];
}

export function ImportClient() {
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [filenameDisplay, setFilenameDisplay] = useState(
    "GK_ITEM_EXPORT_19NOV.xlsx"
  );
  const [job, setJob] = useState<CheckedImportJob | null>(null);
  const [checking, setChecking] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleCheckFile = async () => {
    setErrorMsg(null);
    if (!selectedFile) {
      setErrorMsg("Choose a .xlsx or .csv file first.");
      return;
    }
    setChecking(true);
    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      const res = await apiFetch<{ job: CheckedImportJob }>("/api/setup/import", {
        method: "POST",
        body: formData,
      });
      setJob(res.job);
    } catch (err) {
      setErrorMsg(
        err instanceof ClientApiError ? err.message : "Could not check file."
      );
    } finally {
      setChecking(false);
    }
  };

  const handleLoadRows = async () => {
    if (!job) return;
    setErrorMsg(null);
    setCommitting(true);
    try {
      const res = await apiFetch<{
        job: CheckedImportJob;
        createdCount: number;
        createdBatchCount: number;
        createdBalanceCount: number;
        skippedDuplicates: number;
      }>("/api/setup/import", {
        method: "POST",
        body: JSON.stringify({ action: "COMMIT", jobId: job.id }),
      });
      setJob(res.job);
      showToast(
        `Loaded ${res.createdCount} items, ${res.createdBatchCount} batches, and ${res.createdBalanceCount} site balances. ${res.job.rejectedRows} rows remain held for review.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof ClientApiError ? err.message : "Could not load rows."
      );
    } finally {
      setCommitting(false);
    }
  };

  const expectedSum = job ? job.totalRows : 3214;

  return (
    <div>
      <PageHeader
        title="Import item list"
        subtitle="Check the file before adding catalog items or opening stock"
        actions={
          <div className="flex gap-2">
            {job && (
              <Button variant="outline" onClick={() => window.print()}>
                Print report
              </Button>
            )}
            <Button
              disabled={!job || job.status === "COMMITTED" || committing}
              onClick={handleLoadRows}
            >
              {committing
                ? "Loading..."
                : job?.status === "COMMITTED"
                ? "Rows loaded"
                : "Load rows"}
            </Button>
          </div>
        }
      />

      <div className="no-print mb-5 max-w-2xl">
        <Banner tone="accent-dark" className="mb-4">
          The GK export loads catalog details, expiry dates, and nonnegative whole-unit
          opening stock using QTY_WH=Satpur warehouse, QTY_S01=College Road,
          QTY_S02=Nashik Road, and QTY_S03-S06=Stores 3-6. Negative, fractional,
          blank, duplicate-name/barcode, invalid-expiry, and already-expired stock rows
          are held for review; quantities are never rounded. Stock batches use clearly
          marked <code>OPEN-19NOV-&lt;Excel row&gt;</code> references because the file has no batch number.
          Existing stock and demo history are preserved. Supplier names are linked only
          when the supplier already exists; new suppliers are not created because the
          workbook has no addresses.
        </Banner>
        <FieldLabel htmlFor="import-filename">Excel file</FieldLabel>
        <div className="flex flex-wrap items-center gap-2.5">
          <Input
            id="import-filename"
            value={filenameDisplay}
            readOnly
            className="flex-1 min-w-[240px]"
          />
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0] || null;
              setSelectedFile(f);
              if (f) {
                setFilenameDisplay(f.name);
                setJob(null);
              }
            }}
          />
          <Button
            type="button"
            variant="outline"
            onClick={() => fileInputRef.current?.click()}
          >
            Choose file
          </Button>
          <Button
            type="button"
            disabled={checking}
            onClick={handleCheckFile}
          >
            {checking ? "Checking..." : "Check file"}
          </Button>
        </div>
      </div>

      {errorMsg && (
        <Banner tone="danger" className="mb-4">
          {errorMsg}
        </Banner>
      )}

      <div className="print-sheet space-y-5">
        <TableCard>
          <table className="w-full border-collapse text-left text-[13.5px]">
            <thead>
              <tr className="border-b border-[#D8DEDF] bg-[#F0F2F4] text-[12px] font-medium text-[#68747A]">
                <th className="px-4 py-3">Result</th>
                <th className="px-4 py-3">Rows</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6EAEB]">
              <tr>
                <td className="px-4 py-3">Loaded as is</td>
                <td className="px-4 py-3 tabular-nums">
                  {job ? formatNumber(job.loadedAsIs) : "[after check]"}
                </td>
              </tr>
              <tr>
                <td className="px-4 py-3">Loaded with correction</td>
                <td className="px-4 py-3 tabular-nums">
                  {job ? formatNumber(job.loadedWithCorrection) : "[after check]"}
                </td>
              </tr>
              <tr>
                <td className="px-4 py-3">Left out, with reason</td>
                <td className="px-4 py-3 tabular-nums">
                  {job ? formatNumber(job.rejectedRows) : "[after check]"}
                </td>
              </tr>
            </tbody>
          </table>
        </TableCard>

        <Banner tone="accent-dark">
          The three numbers must add up to {formatNumber(expectedSum)}.
        </Banner>

        {job && job.rows.length > 0 && (
          <TableCard>
            <table className="w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-[#D8DEDF] bg-[#F0F2F4] text-[12px] font-medium text-[#68747A]">
                  <th className="px-4 py-3 w-14">Row</th>
                  <th className="px-4 py-3">Medicine</th>
                  <th className="px-4 py-3">Handling</th>
                  <th className="px-4 py-3">Proposed correction / reason</th>
                  <th className="px-4 py-3">Check note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6EAEB]">
                {job.rows.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2.5 tabular-nums">{r.rowNumber}</td>
                    <td className="px-4 py-2.5 font-medium">{r.medicineName}</td>
                    <td className="px-4 py-2.5">
                      <StatusBadge
                        tone={
                          r.status === "AS_IS"
                            ? "success"
                            : r.status === "CORRECTED"
                            ? "warning"
                            : "danger"
                        }
                      >
                        {r.status === "AS_IS"
                          ? "As is"
                          : r.status === "CORRECTED"
                          ? "With correction"
                          : "Left out"}
                      </StatusBadge>
                    </td>
                    <td className="px-4 py-2.5">
                      {r.rejectionReason || r.proposedCorrection || "—"}
                    </td>
                    <td className="px-4 py-2.5 text-[#68747A]">
                      {r.checkNote || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableCard>
        )}
      </div>
    </div>
  );
}
