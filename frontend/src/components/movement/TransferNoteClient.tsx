"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Button, SkeletonRows } from "@/components/ui/primitives";
import { apiFetch, ClientApiError } from "@/lib/client-api";
import { formatDateDDMMYYYY, formatExpiryMMYY } from "@/lib/format";
import { NotFoundView } from "@/components/ui/StateViews";

interface TransferNoteData {
  organization: {
    name: string;
    address: string;
    phone: string;
    dlNumber: string;
    gstin: string;
  } | null;
  transfer: {
    id: string;
    transferNumber: string;
    sentAt: string;
    vehicleNumber: string | null;
    driverName: string | null;
    managerNote: string | null;
    fromSite: { name: string };
    toSite: { name: string };
    items: {
      id: string;
      sentQty: number;
      receivedQty: number | null;
      medicine: { name: string };
      batch: { batchNumber: string; expiryDate: string };
    }[];
  };
}

function BarcodeGraphic({ value }: { value: string }) {
  // Deterministic Code-128-style bar pattern derived from transfer number characters
  const bars: number[] = [];
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    bars.push(2, (code % 3) + 1, 1, ((code >> 2) % 3) + 1, 2, 1);
  }
  let x = 4;
  return (
    <div className="inline-flex flex-col items-center">
      <svg width="190" height="44" viewBox="0 0 190 44" aria-label={`Barcode ${value}`}>
        {bars.map((w, idx) => {
          const rectX = x;
          x += w + 1.5;
          if (idx % 2 === 1) return null;
          return <rect key={idx} x={rectX} y={2} width={w} height={34} fill="#111111" />;
        })}
      </svg>
      <span className="text-[11px] font-medium tracking-wider text-[#20272B]">
        {value}
      </span>
    </div>
  );
}

export function TransferNoteClient({ transferId }: { transferId: string }) {
  const [data, setData] = useState<TransferNoteData | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    apiFetch<TransferNoteData>(`/api/movement/transfers/${transferId}`)
      .then(setData)
      .catch((err) => {
        if (err instanceof ClientApiError && err.status === 404) {
          setNotFound(true);
        }
      })
      .finally(() => setLoading(false));
  }, [transferId]);

  if (loading) return <SkeletonRows count={5} />;
  if (notFound || !data) return <NotFoundView />;

  const { transfer, organization } = data;
  const emptyRowCount = Math.max(0, 12 - transfer.items.length);

  return (
    <div>
      <div className="no-print mb-5 flex items-center justify-between">
        <Link href="/movement/transfers">
          <Button variant="outline">Back to transfers</Button>
        </Link>
        <Button onClick={() => window.print()}>Print transfer note</Button>
      </div>

      <div className="print-sheet mx-auto max-w-[780px] rounded-[6px] border border-[#D8DEDF] bg-white p-8 text-[#111111]">
        <div className="text-center">
          <h1 className="font-heading text-[22px] font-bold tracking-wide">
            {(organization?.name || "GREENKETTLE PHARMACY GROUP").toUpperCase()}
          </h1>
          <p className="mt-1 text-[11.5px] text-[#4B555A]">
            {organization?.address || "Warehouse: Plot 14, MIDC Satpur, Nashik 422007"} | Tel:{" "}
            {organization?.phone || "0253-XXXXXXX"}
          </p>
          <p className="text-[11.5px] text-[#4B555A]">
            D.L. No. {organization?.dlNumber || "20B / 21B: MH-NSK-XXXXXX"} | GSTIN:{" "}
            {organization?.gstin || "27XXXXX0000X1ZX"}
          </p>
          <h2 className="mt-3 font-heading text-[16px] font-bold tracking-wide">
            STOCK TRANSFER NOTE
          </h2>
        </div>

        <div className="my-3 flex justify-end">
          <BarcodeGraphic value={transfer.transferNumber} />
        </div>

        <table className="w-full border-collapse border border-[#20272B] text-[12.5px] mb-4">
          <tbody>
            <tr>
              <td className="w-1/2 border border-[#20272B] px-3 py-2">
                Transfer No.: {transfer.transferNumber}
              </td>
              <td className="w-1/2 border border-[#20272B] px-3 py-2">
                Date: {formatDateDDMMYYYY(transfer.sentAt)}
              </td>
            </tr>
            <tr>
              <td className="border border-[#20272B] px-3 py-2">
                From: {transfer.fromSite.name}
              </td>
              <td className="border border-[#20272B] px-3 py-2">
                To: {transfer.toSite.name}
              </td>
            </tr>
            <tr>
              <td className="border border-[#20272B] px-3 py-2">
                Vehicle No.: {transfer.vehicleNumber || ""}
              </td>
              <td className="border border-[#20272B] px-3 py-2">
                Driver: {transfer.driverName || ""}
              </td>
            </tr>
          </tbody>
        </table>

        <table className="w-full border-collapse border border-[#20272B] text-[12.5px]">
          <thead>
            <tr className="bg-[#F5F7F7]">
              <th className="w-10 border border-[#20272B] px-2.5 py-2 text-left">Sr.</th>
              <th className="border border-[#20272B] px-2.5 py-2 text-left">Item</th>
              <th className="w-24 border border-[#20272B] px-2.5 py-2 text-left">Batch</th>
              <th className="w-20 border border-[#20272B] px-2.5 py-2 text-left">Expiry</th>
              <th className="w-20 border border-[#20272B] px-2.5 py-2 text-left">Qty sent</th>
              <th className="w-20 border border-[#20272B] px-2.5 py-2 text-left">Qty recd.</th>
              <th className="w-28 border border-[#20272B] px-2.5 py-2 text-left">Remarks</th>
            </tr>
          </thead>
          <tbody>
            {transfer.items.map((item, idx) => (
              <tr key={item.id}>
                <td className="border border-[#20272B] px-2.5 py-2">{idx + 1}</td>
                <td className="border border-[#20272B] px-2.5 py-2">
                  {item.medicine.name}
                </td>
                <td className="border border-[#20272B] px-2.5 py-2">
                  {item.batch.batchNumber}
                </td>
                <td className="border border-[#20272B] px-2.5 py-2">
                  {formatExpiryMMYY(item.batch.expiryDate)}
                </td>
                <td className="border border-[#20272B] px-2.5 py-2 tabular-nums">
                  {item.sentQty}
                </td>
                <td className="border border-[#20272B] px-2.5 py-2 tabular-nums">
                  {item.receivedQty ?? ""}
                </td>
                <td className="border border-[#20272B] px-2.5 py-2">
                  {idx === 0 ? transfer.managerNote || "" : ""}
                </td>
              </tr>
            ))}
            {Array.from({ length: emptyRowCount }).map((_, idx) => (
              <tr key={`empty-${idx}`}>
                <td className="border border-[#20272B] px-2.5 py-2">
                  {transfer.items.length + idx + 1}
                </td>
                <td className="border border-[#20272B] px-2.5 py-2">&nbsp;</td>
                <td className="border border-[#20272B] px-2.5 py-2">&nbsp;</td>
                <td className="border border-[#20272B] px-2.5 py-2">&nbsp;</td>
                <td className="border border-[#20272B] px-2.5 py-2">&nbsp;</td>
                <td className="border border-[#20272B] px-2.5 py-2">&nbsp;</td>
                <td className="border border-[#20272B] px-2.5 py-2">&nbsp;</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-16 flex items-center justify-between text-[12.5px]">
          <div>Dispatched by: __________________________</div>
          <div>Receiver signature and stamp: __________________________</div>
        </div>
      </div>
    </div>
  );
}
