"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Button,
  FieldLabel,
  Input,
  PageHeader,
  SkeletonRows,
  TableCard,
} from "@/components/ui/primitives";
import { apiFetch } from "@/lib/client-api";
import { formatDateDDMMYYYY } from "@/lib/format";

interface RegisterRow {
  id: string;
  issuedAt: string;
  siteName: string;
  medicineName: string;
  batchNumber: string;
  quantity: number;
  doctorName: string;
  registrationNumber: string;
  pharmacistName: string;
}

export function ScheduleHClient() {
  const [fromDate, setFromDate] = useState("2026-12-01");
  const [toDate, setToDate] = useState("2026-12-31");
  const [entries, setEntries] = useState<RegisterRow[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ entries: RegisterRow[] }>(
        `/api/control/schedule-h?from=${fromDate}&to=${toDate}`
      );
      setEntries(res.entries);
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div>
      <PageHeader
        title="Schedule H register"
        subtitle="Every prescription issue, for the inspector"
        actions={
          <Button onClick={() => window.print()}>Print register</Button>
        }
      />

      <div className="no-print mb-5 flex flex-wrap items-end gap-4 max-w-lg">
        <div className="w-44">
          <FieldLabel htmlFor="sh-from">From</FieldLabel>
          <Input
            id="sh-from"
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
          />
        </div>
        <div className="w-44">
          <FieldLabel htmlFor="sh-to">To</FieldLabel>
          <Input
            id="sh-to"
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
          />
        </div>
      </div>

      {loading ? (
        <SkeletonRows count={4} />
      ) : (
        <div className="print-sheet">
          <div className="hidden print:block mb-4 text-center">
            <h2 className="font-heading text-lg font-bold">
              GREENKETTLE PHARMACY GROUP — SCHEDULE H REGISTER
            </h2>
            <p className="text-xs">
              Period: {formatDateDDMMYYYY(fromDate)} to {formatDateDDMMYYYY(toDate)}
            </p>
          </div>
          <TableCard>
            <table className="w-full border-collapse text-left text-[13.5px]">
              <thead>
                <tr className="border-b border-[#D8DEDF] bg-[#F0F2F4] text-[12px] font-medium text-[#68747A]">
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Medicine</th>
                  <th className="px-4 py-3">Batch</th>
                  <th className="px-4 py-3">Qty</th>
                  <th className="px-4 py-3">Doctor</th>
                  <th className="px-4 py-3">Reg. number</th>
                  <th className="px-4 py-3">Pharmacist</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6EAEB]">
                {entries.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-4 text-[#68747A]">
                      No Schedule H issues in this date range.
                    </td>
                  </tr>
                ) : (
                  entries.map((entry) => (
                    <tr key={entry.id}>
                      <td className="px-4 py-3">
                        {formatDateDDMMYYYY(entry.issuedAt)}
                      </td>
                      <td className="px-4 py-3">{entry.medicineName}</td>
                      <td className="px-4 py-3">{entry.batchNumber}</td>
                      <td className="px-4 py-3 tabular-nums">{entry.quantity}</td>
                      <td className="px-4 py-3">{entry.doctorName}</td>
                      <td className="px-4 py-3">{entry.registrationNumber}</td>
                      <td className="px-4 py-3">{entry.pharmacistName}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </TableCard>
        </div>
      )}
    </div>
  );
}
