"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Camera } from "lucide-react";
import {
  Banner,
  BarcodeScannerModal,
  Button,
  FieldLabel,
  Input,
  PageHeader,
  SkeletonRows,
  StateCard,
  TableCard,
} from "@/components/ui/primitives";
import { apiFetch, ClientApiError } from "@/lib/client-api";
import { formatDateShort, formatNumber } from "@/lib/format";
import { ConnectionLostView } from "@/components/ui/StateViews";
import { io } from "socket.io-client";

interface FindStockRow {
  siteId: string;
  siteName: string;
  isCurrentUserSite: boolean;
  quantity: number;
  earliestExpiry: string | null;
  batchNumber: string | null;
}

interface FindStockResult {
  medicine: {
    id: string;
    name: string;
    genericName: string | null;
    unitLabel: string;
    schedule: string;
  } | null;
  rows: FindStockRow[];
  totalInStock?: number;
  onVan?: number;
  suggestions?: {
    id: string;
    name: string;
    genericName: string | null;
    packSizes: { packName: string; barcode: string | null }[];
  }[];
}

export function FindStockClient({
  canViewStockCard,
}: {
  canViewStockCard: boolean;
}) {
  const searchParams = useSearchParams();
  const initialQuery = searchParams.get("q") || "Paracetamol 500 mg tablet";

  const [query, setQuery] = useState(initialQuery);
  const [data, setData] = useState<FindStockResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [connectionLost, setConnectionLost] = useState(false);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const searchTextRef = useRef(query);

  const runSearch = useCallback(async (searchText: string) => {
    setLoading(true);
    setConnectionLost(false);
    try {
      const res = await apiFetch<FindStockResult>(
        `/api/stock/find?q=${encodeURIComponent(searchText.trim())}`
      );
      setData(res);
    } catch (err) {
      if (err instanceof ClientApiError && err.isConnectionLost) {
        setConnectionLost(true);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    runSearch(initialQuery);
  }, [initialQuery, runSearch]);

  useEffect(() => {
    searchTextRef.current = query;
  }, [query]);

  useEffect(() => {
    const socket = io(
      process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000",
      { withCredentials: true }
    );
    const refreshStock = () => runSearch(searchTextRef.current);

    socket.on("connect", () => setRealtimeConnected(true));
    socket.on("disconnect", () => setRealtimeConnected(false));
    socket.on("connect_error", () => setRealtimeConnected(false));
    socket.on("stock:changed", refreshStock);

    return () => {
      socket.off("stock:changed", refreshStock);
      socket.disconnect();
    };
  }, [runSearch]);

  if (connectionLost) {
    return (
      <ConnectionLostView
        pageTitle="Find stock"
        onRetry={() => runSearch(query)}
      />
    );
  }

  return (
    <div>
      <PageHeader
        title="Find stock"
        subtitle={loading ? "Loading" : "Stock at every site, live"}
      />
      <p className="mb-3 text-[12.5px] text-[#68747A]" aria-live="polite">
        Live stock updates {realtimeConnected ? "connected" : "reconnecting"}.
      </p>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          runSearch(query);
        }}
        className="mb-6 max-w-2xl"
      >
        <FieldLabel htmlFor="find-stock-query">
          Medicine name or barcode
        </FieldLabel>
        <div className="flex flex-wrap items-center gap-2.5">
          <Input
            id="find-stock-query"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search Paracetamol, Amoxicillin, generic name, or barcode"
            className="flex-1 min-w-[240px]"
          />
          <Button type="submit" disabled={loading}>
            Search
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => setScannerOpen(true)}
            title="Scan barcode"
          >
            <Camera className="h-4 w-4" />
            <span className="hidden sm:inline">Scan</span>
          </Button>
        </div>
      </form>

      {loading ? (
        <div className="space-y-3">
          <p className="text-[13px] text-[#68747A]">Loading stock…</p>
          <SkeletonRows count={5} />
        </div>
      ) : !data?.medicine && query.trim() ? (
        <StateCard
          variant="empty"
          title="No medicine matches"
          description="Check the spelling, try the generic name, or scan the barcode."
          actions={
            <Button
              onClick={() => {
                setQuery("");
                runSearch("");
              }}
            >
              Search again
            </Button>
          }
        />
      ) : data?.suggestions ? (
        <div className="space-y-3">
          <p className="text-[13px] text-[#68747A]">
            Select a medicine to check stock across all sites:
          </p>
          <div className="flex flex-wrap gap-2">
            {data.suggestions.map((m) => (
              <Button
                key={m.id}
                variant="outline"
                size="sm"
                onClick={() => {
                  setQuery(m.name);
                  runSearch(m.name);
                }}
              >
                {m.name}
              </Button>
            ))}
          </div>
        </div>
      ) : data?.medicine ? (
        <div className="space-y-5">
          <TableCard>
            <table className="w-full border-collapse text-left text-[13.5px]">
              <thead>
                <tr className="border-b border-[#D8DEDF] bg-[#F0F2F4] text-[12px] font-medium text-[#68747A]">
                  <th className="px-4 py-3">Place</th>
                  <th className="px-4 py-3 capitalize">
                    {data.medicine.unitLabel}
                  </th>
                  <th className="px-4 py-3">Earliest expiry</th>
                  <th className="px-4 py-3">Batch</th>
                  {canViewStockCard && <th className="px-4 py-3 text-right">Stock card</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6EAEB]">
                {data.rows.map((row) => (
                  <tr key={row.siteId} className="hover:bg-[#FAFBFB]">
                    <td className="px-4 py-3 font-normal text-[#20272B]">
                      {row.siteName}
                      {row.isCurrentUserSite && " (you)"}
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      {row.quantity === 0 ? (
                        <span className="font-semibold text-[#B33D3D]">
                          0 · Out of stock
                        </span>
                      ) : (
                        <span className="text-[#20272B]">
                          {formatNumber(row.quantity)}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-[#20272B]">
                      {row.earliestExpiry ? formatDateShort(row.earliestExpiry) : "—"}
                    </td>
                    <td className="px-4 py-3 text-[#20272B]">
                      {row.batchNumber || "—"}
                    </td>
                    {canViewStockCard && (
                      <td className="px-4 py-3 text-right">
                        <Link
                          href={`/stock/card?medicineId=${data.medicine!.id}&siteId=${row.siteId}`}
                          className="text-[12.5px] font-medium text-[#0D5045] hover:underline"
                        >
                          View card
                        </Link>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </TableCard>

          <Banner tone="success">
            Total in stores and warehouse: {formatNumber(data.totalInStock ?? 0)}{" "}
            {data.medicine.unitLabel}. On the van: {formatNumber(data.onVan ?? 0)} more.
          </Banner>
        </div>
      ) : null}

      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={(code) => {
          setQuery(code);
          runSearch(code);
        }}
      />
    </div>
  );
}
