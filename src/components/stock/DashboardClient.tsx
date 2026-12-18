"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { RoleCode } from "@prisma/client";
import {
  Button,
  PageHeader,
  SkeletonRows,
  StatusBadge,
} from "@/components/ui/primitives";
import { apiFetch, ClientApiError } from "@/lib/client-api";
import { formatNumber } from "@/lib/format";
import { ConnectionLostView } from "@/components/ui/StateViews";

interface DashboardData {
  scopeLabel: string;
  kpis: {
    expiringBatchesCount: number;
    transfersOnVanCount: number;
    firstTransferNumber: string | null;
    countsWaitingCount: number;
    largeDifferenceCount: number;
    outOfStockCount: number;
    firstOutOfStockLabel: string;
  };
  paracetamolBySite: { siteId: string; siteName: string; quantity: number }[];
  paracetamolOnVan: number;
  needsAttention: {
    id: string;
    title: string;
    subtitle: string;
    badge: string;
    tone: "warning" | "muted" | "danger";
    href: string;
  }[];
}

export function DashboardClient({ userRole }: { userRole: RoleCode }) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [connectionLost, setConnectionLost] = useState(false);

  const load = async () => {
    setLoading(true);
    setConnectionLost(false);
    try {
      const res = await apiFetch<DashboardData>("/api/dashboard");
      setData(res);
    } catch (err) {
      if (err instanceof ClientApiError && err.isConnectionLost) {
        setConnectionLost(true);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (connectionLost) {
    return <ConnectionLostView pageTitle="Dashboard" onRetry={load} />;
  }

  const todayFormatted = new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date("2026-12-16T00:00:00Z"));

  const canNewOrder =
    userRole === RoleCode.ADMINISTRATOR || userRole === RoleCode.WAREHOUSE_MANAGER;

  const maxSiteQty = Math.max(
    1,
    ...(data?.paracetamolBySite.map((s) => s.quantity) ?? [2400])
  );

  return (
    <div>
      <PageHeader
        title="Dashboard"
        subtitle={`${todayFormatted} · ${data?.scopeLabel ?? "Greenkettle Pharmacy Group"}`}
        actions={
          <>
            <Link href="/stock/find">
              <Button variant="outline">Find stock</Button>
            </Link>
            {canNewOrder ? (
              <Link href="/movement/orders">
                <Button>New order</Button>
              </Link>
            ) : (
              <Link href="/movement/requests">
                <Button>Request stock</Button>
              </Link>
            )}
          </>
        }
      />

      {loading || !data ? (
        <SkeletonRows count={5} />
      ) : (
        <div className="space-y-6">
          {/* 4 KPI Summary Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Link
              href={canNewOrder ? "/control/expiring" : "/stock/find"}
              className="rounded-[8px] border border-[#D8DEDF] bg-white p-4 transition-colors hover:border-[#B8C2C5]"
            >
              <div className="text-[12.5px] text-[#68747A]">
                Batches expiring in 60 days
              </div>
              <div className="mt-2 flex items-baseline gap-2.5">
                <span className="font-heading text-[28px] font-bold leading-none text-[#20272B] tabular-nums">
                  {data.kpis.expiringBatchesCount}
                </span>
                <StatusBadge tone="warning">Return to supplier</StatusBadge>
              </div>
            </Link>

            <Link
              href={canNewOrder ? "/movement/transfers" : "/movement/van-arrivals"}
              className="rounded-[8px] border border-[#D8DEDF] bg-white p-4 transition-colors hover:border-[#B8C2C5]"
            >
              <div className="text-[12.5px] text-[#68747A]">
                Transfers on the van
              </div>
              <div className="mt-2 flex items-baseline gap-2.5">
                <span className="font-heading text-[28px] font-bold leading-none text-[#20272B] tabular-nums">
                  {data.kpis.transfersOnVanCount}
                </span>
                <StatusBadge tone="muted">
                  {data.kpis.firstTransferNumber ?? "None"}
                </StatusBadge>
              </div>
            </Link>

            <Link
              href="/control/approvals"
              className="rounded-[8px] border border-[#D8DEDF] bg-white p-4 transition-colors hover:border-[#B8C2C5]"
            >
              <div className="text-[12.5px] text-[#68747A]">
                Counts waiting approval
              </div>
              <div className="mt-2 flex items-baseline gap-2.5">
                <span className="font-heading text-[28px] font-bold leading-none text-[#20272B] tabular-nums">
                  {data.kpis.countsWaitingCount}
                </span>
                <StatusBadge tone="warning">
                  {data.kpis.largeDifferenceCount > 0
                    ? `${data.kpis.largeDifferenceCount} is a large difference`
                    : "Review pending"}
                </StatusBadge>
              </div>
            </Link>

            <Link
              href="/stock/find?q=Paracetamol"
              className="rounded-[8px] border border-[#D8DEDF] bg-white p-4 transition-colors hover:border-[#B8C2C5]"
            >
              <div className="text-[12.5px] text-[#68747A]">Out of stock</div>
              <div className="mt-2 flex items-baseline gap-2.5">
                <span className="font-heading text-[28px] font-bold leading-none text-[#20272B] tabular-nums">
                  {data.kpis.outOfStockCount}
                </span>
                <StatusBadge tone={data.kpis.outOfStockCount > 0 ? "danger" : "success"}>
                  {data.kpis.firstOutOfStockLabel}
                </StatusBadge>
              </div>
            </Link>
          </div>

          {/* Two Main Cards */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* Left: Paracetamol 500 mg by site */}
            <div className="rounded-[8px] border border-[#D8DEDF] bg-white p-5">
              <h2 className="font-heading text-[17px] font-bold text-[#20272B]">
                Paracetamol 500 mg by site
              </h2>
              <p className="mt-0.5 text-[12.5px] text-[#68747A]">
                Tablets in stock. Another {formatNumber(data.paracetamolOnVan)} are on the van.
              </p>

              <div className="mt-5 space-y-3.5">
                {data.paracetamolBySite.map((site) => {
                  const pct =
                    site.quantity > 0
                      ? Math.max(2, Math.round((site.quantity / maxSiteQty) * 100))
                      : 0;
                  return (
                    <div
                      key={site.siteId}
                      className="grid grid-cols-[130px_1fr_56px] items-center gap-3 text-[13px]"
                    >
                      <span className="truncate text-[#20272B]">{site.siteName}</span>
                      <div className="h-3 w-full overflow-hidden rounded-full bg-[#F0F3F3]">
                        {pct > 0 && (
                          <div
                            className="h-full rounded-full bg-[#0D5045]"
                            style={{ width: `${pct}%` }}
                          />
                        )}
                      </div>
                      <span className="text-right font-semibold text-[#20272B] tabular-nums">
                        {formatNumber(site.quantity)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Right: Needs attention */}
            <div className="rounded-[8px] border border-[#D8DEDF] bg-white p-5">
              <h2 className="font-heading text-[17px] font-bold text-[#20272B]">
                Needs attention
              </h2>

              <div className="mt-4 divide-y divide-[#ECEFEF]">
                {data.needsAttention.length === 0 ? (
                  <p className="py-6 text-sm text-[#68747A]">
                    No urgent exceptions waiting.
                  </p>
                ) : (
                  data.needsAttention.map((item) => (
                    <Link
                      key={item.id}
                      href={item.href}
                      className="flex items-center justify-between gap-4 py-3.5 first:pt-1 last:pb-1 hover:bg-[#FAFBFB] -mx-2 px-2 rounded transition-colors"
                    >
                      <div>
                        <div className="text-[13.5px] font-semibold text-[#20272B]">
                          {item.title}
                        </div>
                        <div className="mt-0.5 text-[12.5px] text-[#68747A]">
                          {item.subtitle}
                        </div>
                      </div>
                      <StatusBadge tone={item.tone}>{item.badge}</StatusBadge>
                    </Link>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
