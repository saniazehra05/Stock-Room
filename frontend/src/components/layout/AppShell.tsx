"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowLeftRight,
  ArrowRight,
  Box,
  BookOpen,
  Building2,
  Check,
  Clock,
  Download,
  FileText,
  LayoutGrid,
  ListChecks,
  LogOut,
  Menu,
  MessageSquare,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  TrendingUp,
  Truck,
  Upload,
  User,
  X,
} from "lucide-react";
import type { SessionUser } from "@/lib/auth";
import {
  getNavigationForRole,
  getRoleInitials,
  getRoleLabel,
  NavSectionKey,
} from "@/lib/rbac";
import { apiFetch } from "@/lib/client-api";
import { cn } from "@/components/ui/primitives";

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  LayoutGrid,
  Search,
  Box,
  FileText,
  Download,
  Truck,
  ArrowLeftRight,
  ArrowRight,
  MessageSquare,
  Check,
  ListChecks,
  ShieldCheck,
  SlidersHorizontal,
  Clock,
  BookOpen,
  User,
  Building2,
  TrendingUp,
  Upload,
};

function getSectionFromPath(pathname: string): NavSectionKey {
  if (pathname.startsWith("/movement")) return "movement";
  if (pathname.startsWith("/control")) return "control";
  if (pathname.startsWith("/setup")) return "setup";
  return "stock";
}

function getRailIcon(key: NavSectionKey) {
  switch (key) {
    case "stock":
      return Box;
    case "movement":
      return ArrowLeftRight;
    case "control":
      return ShieldCheck;
    case "setup":
      return Menu;
  }
}

export function AppShell({
  user,
  children,
}: {
  user: SessionUser;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);

  const nav = useMemo(() => getNavigationForRole(user.role), [user.role]);
  const [selectedSection, setSelectedSection] = useState<NavSectionKey>(() =>
    getSectionFromPath(pathname)
  );

  // Sync active section with route navigation
  const activeSection = useMemo(() => {
    const fromPath = getSectionFromPath(pathname);
    if (nav.sections.some((s) => s.key === fromPath)) {
      return fromPath;
    }
    return selectedSection;
  }, [pathname, nav.sections, selectedSection]);

  const sectionItems = nav.items.filter((i) => i.section === activeSection);
  const roleLabel = getRoleLabel(user.role);
  const initials = getRoleInitials(user.role);

  const handleSectionClick = (sectionKey: NavSectionKey) => {
    setSelectedSection(sectionKey);
    const firstItem = nav.items.find((i) => i.section === sectionKey);
    if (firstItem) {
      router.push(firstItem.href);
    }
  };

  const handleSiteChange = async (siteId: string) => {
    await apiFetch("/api/auth/me", {
      method: "PATCH",
      body: JSON.stringify({ siteId: siteId === "ALL" ? null : siteId }),
    });
    router.refresh();
  };

  const handleSignOut = async () => {
    await apiFetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    router.push("/login?reason=signed_out");
  };

  const showSiteSwitcher =
    user.role === "ADMINISTRATOR" || user.assignedSites.length > 1;

  return (
    <div className="flex min-h-screen bg-white text-[#20272B]">
      {/* Desktop Far-Left Icon Rail */}
      <aside className="no-print hidden md:flex w-[64px] shrink-0 flex-col items-center bg-[#10342F] py-3 text-white">
        <div className="mb-5 flex h-9 w-9 items-center justify-center rounded-[6px] bg-white text-[13px] font-bold tracking-tight text-[#10342F]">
          SR
        </div>
        <nav className="flex w-full flex-col items-center gap-1.5 px-1.5" aria-label="Primary sections">
          {nav.sections.map((section) => {
            const Icon = getRailIcon(section.key);
            const isActive = activeSection === section.key;
            return (
              <button
                key={section.key}
                type="button"
                onClick={() => handleSectionClick(section.key)}
                className={cn(
                  "flex w-full flex-col items-center justify-center gap-1 rounded-[6px] py-2 text-[10.5px] font-medium transition-colors cursor-pointer",
                  isActive
                    ? "bg-[#1D4E45] text-white"
                    : "text-[#B8D1CB] hover:bg-[#16423A] hover:text-white"
                )}
              >
                <Icon className="h-4 w-4" />
                <span>{section.label}</span>
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Desktop Secondary Sidebar */}
      <aside className="no-print hidden md:flex w-[206px] shrink-0 flex-col justify-between border-r border-[#D8DEDF] bg-[#F5F7F7]">
        <div>
          <div className="border-b border-transparent px-4 pt-4 pb-3">
            <div className="font-heading text-[16px] font-bold leading-tight text-[#20272B]">
              StockRoom
            </div>
            <div className="text-[12px] text-[#68747A]">Greenkettle</div>
          </div>

          <div className="px-3 pt-2">
            <div className="mb-2 px-2 text-[11.5px] font-medium text-[#68747A]">
              {nav.sections.find((s) => s.key === activeSection)?.label}
            </div>
            <nav className="space-y-0.5" aria-label="Section pages">
              {sectionItems.map((item) => {
                const Icon = ICON_MAP[item.icon] || Box;
                const isActive =
                  pathname === item.href ||
                  (item.href !== "/dashboard" && pathname.startsWith(item.href + "/"));
                return (
                  <Link
                    key={item.id}
                    href={item.href}
                    className={cn(
                      "flex items-center gap-2.5 rounded-[6px] px-2.5 py-2 text-[13px] transition-colors",
                      isActive
                        ? "bg-[#DCECE7] font-semibold text-[#10342F]"
                        : "font-normal text-[#434E54] hover:bg-[#E9EEEE]"
                    )}
                  >
                    <Icon
                      className={cn(
                        "h-4 w-4 shrink-0",
                        isActive ? "text-[#0D5045]" : "text-[#68747A]"
                      )}
                    />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>
        </div>

        {/* Bottom User Profile & Sign Out */}
        <div className="border-t border-[#E6EAEB] p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0D5045] text-xs font-bold text-white">
                {initials}
              </div>
              <div className="min-w-0">
                <div className="truncate text-[12.5px] font-semibold text-[#20272B]">
                  {roleLabel}
                </div>
                <div className="truncate text-[11px] text-[#68747A]">
                  {user.fullName}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              title="Sign out"
              aria-label="Sign out"
              className="rounded p-1.5 text-[#68747A] hover:bg-[#E4EAEB] hover:text-[#20272B] cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 flex w-72 flex-col justify-between bg-[#F5F7F7]">
            <div>
              <div className="flex items-center justify-between bg-[#10342F] px-4 py-3 text-white">
                <div>
                  <div className="font-heading text-base font-bold">StockRoom</div>
                  <div className="text-xs text-[#B8D1CB]">Greenkettle Pharmacy Group</div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  aria-label="Close navigation"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="p-3 space-y-4 overflow-y-auto max-h-[calc(100vh-120px)]">
                {nav.sections.map((section) => (
                  <div key={section.key}>
                    <div className="mb-1 px-2 text-xs font-semibold uppercase tracking-wide text-[#68747A]">
                      {section.label}
                    </div>
                    <div className="space-y-0.5">
                      {nav.items
                        .filter((i) => i.section === section.key)
                        .map((item) => {
                          const Icon = ICON_MAP[item.icon] || Box;
                          const isActive = pathname === item.href;
                          return (
                            <Link
                              key={item.id}
                              href={item.href}
                              onClick={() => setMobileOpen(false)}
                              className={cn(
                                "flex items-center gap-2.5 rounded-[6px] px-2.5 py-2 text-sm",
                                isActive
                                  ? "bg-[#DCECE7] font-semibold text-[#10342F]"
                                  : "text-[#434E54]"
                              )}
                            >
                              <Icon className="h-4 w-4" />
                              <span>{item.label}</span>
                            </Link>
                          );
                        })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="border-t border-[#D8DEDF] p-3 flex items-center justify-between">
              <div className="text-xs">
                <div className="font-semibold text-[#20272B]">{user.fullName}</div>
                <div className="text-[#68747A]">{roleLabel}</div>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                className="flex items-center gap-1 rounded border border-[#D8DEDF] bg-white px-2.5 py-1.5 text-xs font-medium"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Header */}
        <header className="no-print flex h-[54px] shrink-0 items-center justify-between border-b border-[#D8DEDF] bg-white px-4 md:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded p-1.5 text-[#20272B] hover:bg-[#F5F7F7] md:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="text-[13.5px] text-[#68747A]">
              Greenkettle Pharmacy Group
            </span>
          </div>

          <div className="flex items-center gap-2 text-[13.5px]">
            {showSiteSwitcher ? (
              <select
                aria-label="Switch site"
                value={user.activeSiteId ?? "ALL"}
                onChange={(e) => handleSiteChange(e.target.value)}
                className="rounded border border-transparent bg-transparent py-1 pr-1 text-[13.5px] text-[#20272B] hover:border-[#D8DEDF] focus:border-[#0D5045] focus:outline-none cursor-pointer"
              >
                {user.role === "ADMINISTRATOR" && (
                  <option value="ALL">All sites</option>
                )}
                {user.assignedSites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            ) : (
              <span className="text-[#20272B]">{user.activeSiteName}</span>
            )}
            <span className="text-[#68747A]">·</span>
            <span className="font-semibold text-[#20272B]">{roleLabel}</span>
            <details className="relative ml-2">
              <summary
                aria-label="Account menu"
                className="flex list-none cursor-pointer items-center gap-2 rounded-md border border-[#D8DEDF] px-2.5 py-1.5 hover:bg-[#F5F7F7]"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#0D5045] text-[10px] font-bold text-white">
                  {initials}
                </span>
                <span className="hidden max-w-32 truncate sm:inline">{user.fullName}</span>
              </summary>
              <div className="absolute right-0 top-full z-30 mt-2 w-56 rounded-md border border-[#D8DEDF] bg-white p-2 shadow-lg">
                <div className="border-b border-[#E6EAEB] px-2 pb-2">
                  <div className="truncate text-[13px] font-semibold text-[#20272B]">
                    {user.fullName}
                  </div>
                  <div className="text-xs text-[#68747A]">{roleLabel}</div>
                </div>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="mt-2 flex w-full items-center gap-2 rounded px-2 py-2 text-left text-[13px] font-medium text-[#434E54] hover:bg-[#F5F7F7]"
                >
                  <LogOut className="h-4 w-4" />
                  Sign out
                </button>
              </div>
            </details>
          </div>
        </header>

        {/* Main Workspace */}
        <main className="flex-1 bg-white px-4 py-6 md:px-9 md:py-7">
          {children}
        </main>
      </div>
    </div>
  );
}
