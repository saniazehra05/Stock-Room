import { RoleCode } from "@prisma/client";

export type NavSectionKey = "stock" | "movement" | "control" | "setup";

export interface NavItemDef {
  id: string;
  label: string;
  href: string;
  section: NavSectionKey;
  icon: string;
}

export type Permission =
  | "dashboard:view"
  | "stock:find"
  | "stock:card:view"
  | "stock:card:reverse"
  | "items:view"
  | "items:manage"
  | "po:view"
  | "po:create"
  | "delivery:receive"
  | "dispatch:create"
  | "transfers:view"
  | "requests:create"
  | "requests:view"
  | "van:receive"
  | "issue:standard"
  | "issue:schedule_h"
  | "issue:override_batch"
  | "count:submit"
  | "count:approve"
  | "adjust:create"
  | "adjust:approve_small"
  | "adjust:approve_large"
  | "expiring:view"
  | "returns:manage"
  | "schedule_h:view"
  | "users:manage"
  | "sites:manage"
  | "suppliers:manage"
  | "import:manage";

const ROLE_PERMISSIONS: Record<RoleCode, Permission[]> = {
  ADMINISTRATOR: [
    "dashboard:view",
    "stock:find",
    "stock:card:view",
    "stock:card:reverse",
    "items:view",
    "items:manage",
    "po:view",
    "po:create",
    "delivery:receive",
    "dispatch:create",
    "transfers:view",
    "requests:view",
    "count:submit",
    "count:approve",
    "adjust:create",
    "adjust:approve_small",
    "adjust:approve_large",
    "expiring:view",
    "returns:manage",
    "schedule_h:view",
    "users:manage",
    "sites:manage",
    "suppliers:manage",
    "import:manage",
  ],
  WAREHOUSE_MANAGER: [
    "dashboard:view",
    "stock:find",
    "stock:card:view",
    "stock:card:reverse",
    "items:view",
    "po:view",
    "po:create",
    "delivery:receive",
    "dispatch:create",
    "transfers:view",
    "requests:view",
    "count:submit",
    "count:approve",
    "adjust:create",
    "adjust:approve_small",
    "expiring:view",
    "returns:manage",
  ],
  STORE_MANAGER: [
    "dashboard:view",
    "stock:find",
    "stock:card:view",
    "stock:card:reverse",
    "requests:create",
    "requests:view",
    "van:receive",
    "transfers:view",
    "count:submit",
    "count:approve",
    "adjust:create",
    "adjust:approve_small",
  ],
  PHARMACIST: [
    "stock:find",
    "stock:card:view",
    "issue:standard",
    "issue:schedule_h",
    "issue:override_batch",
    "count:submit",
    "schedule_h:view",
  ],
  STORE_STAFF: [
    "stock:find",
    "issue:standard",
    "requests:create",
    "requests:view",
    "count:submit",
  ],
};

export function hasPermission(role: RoleCode, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export function getDefaultHomePath(role: RoleCode): string {
  switch (role) {
    case RoleCode.ADMINISTRATOR:
    case RoleCode.STORE_MANAGER:
      return "/dashboard";
    case RoleCode.WAREHOUSE_MANAGER:
      return "/movement/orders";
    case RoleCode.PHARMACIST:
      return "/movement/issue";
    case RoleCode.STORE_STAFF:
      return "/stock/find";
  }
}

export function getNavigationForRole(role: RoleCode): {
  sections: { key: NavSectionKey; label: string }[];
  items: NavItemDef[];
} {
  const allItems: (NavItemDef & { roles: RoleCode[] })[] = [
    // Stock section
    {
      id: "dashboard",
      label: "Dashboard",
      href: "/dashboard",
      section: "stock",
      icon: "LayoutGrid",
      roles: [RoleCode.ADMINISTRATOR, RoleCode.STORE_MANAGER],
    },
    {
      id: "find-stock",
      label: "Find stock",
      href: "/stock/find",
      section: "stock",
      icon: "Search",
      roles: [
        RoleCode.ADMINISTRATOR,
        RoleCode.WAREHOUSE_MANAGER,
        RoleCode.STORE_MANAGER,
        RoleCode.PHARMACIST,
        RoleCode.STORE_STAFF,
      ],
    },
    {
      id: "items",
      label: "Items",
      href: "/stock/items",
      section: "stock",
      icon: "Box",
      roles: [RoleCode.ADMINISTRATOR],
    },

    // Movement section
    {
      id: "orders",
      label: "Orders",
      href: "/movement/orders",
      section: "movement",
      icon: "FileText",
      roles: [RoleCode.ADMINISTRATOR, RoleCode.WAREHOUSE_MANAGER],
    },
    {
      id: "receive",
      label: "Receive",
      href: "/movement/receive",
      section: "movement",
      icon: "Download",
      roles: [RoleCode.ADMINISTRATOR, RoleCode.WAREHOUSE_MANAGER],
    },
    {
      id: "dispatch",
      label: "Dispatch",
      href: "/movement/dispatch",
      section: "movement",
      icon: "Truck",
      roles: [RoleCode.ADMINISTRATOR, RoleCode.WAREHOUSE_MANAGER],
    },
    {
      id: "transfers",
      label: "Transfers",
      href: "/movement/transfers",
      section: "movement",
      icon: "ArrowLeftRight",
      roles: [RoleCode.ADMINISTRATOR, RoleCode.WAREHOUSE_MANAGER],
    },
    {
      id: "issue",
      label: "Issue",
      href: "/movement/issue",
      section: "movement",
      icon: "ArrowRight",
      roles: [RoleCode.PHARMACIST, RoleCode.STORE_STAFF],
    },
    {
      id: "requests",
      label: "Requests",
      href: "/movement/requests",
      section: "movement",
      icon: "MessageSquare",
      roles: [
        RoleCode.ADMINISTRATOR,
        RoleCode.WAREHOUSE_MANAGER,
        RoleCode.STORE_MANAGER,
        RoleCode.STORE_STAFF,
      ],
    },
    {
      id: "van-arrivals",
      label: "Van arrivals",
      href: "/movement/van-arrivals",
      section: "movement",
      icon: "Check",
      roles: [RoleCode.STORE_MANAGER],
    },

    // Control section
    {
      id: "count",
      label: "Count",
      href: "/control/count",
      section: "control",
      icon: "ListChecks",
      roles: [
        RoleCode.ADMINISTRATOR,
        RoleCode.WAREHOUSE_MANAGER,
        RoleCode.STORE_MANAGER,
        RoleCode.PHARMACIST,
        RoleCode.STORE_STAFF,
      ],
    },
    {
      id: "approvals",
      label: "Approvals",
      href: "/control/approvals",
      section: "control",
      icon: "ShieldCheck",
      roles: [
        RoleCode.ADMINISTRATOR,
        RoleCode.WAREHOUSE_MANAGER,
        RoleCode.STORE_MANAGER,
      ],
    },
    {
      id: "adjust",
      label: "Adjust",
      href: "/control/adjust",
      section: "control",
      icon: "SlidersHorizontal",
      roles: [
        RoleCode.ADMINISTRATOR,
        RoleCode.WAREHOUSE_MANAGER,
        RoleCode.STORE_MANAGER,
      ],
    },
    {
      id: "expiring",
      label: "Expiring",
      href: "/control/expiring",
      section: "control",
      icon: "Clock",
      roles: [RoleCode.ADMINISTRATOR, RoleCode.WAREHOUSE_MANAGER],
    },
    {
      id: "schedule-h",
      label: "Schedule H",
      href: "/control/schedule-h",
      section: "control",
      icon: "BookOpen",
      roles: [RoleCode.ADMINISTRATOR, RoleCode.PHARMACIST],
    },

    // Setup section (Admin only)
    {
      id: "users",
      label: "Users",
      href: "/setup/users",
      section: "setup",
      icon: "User",
      roles: [RoleCode.ADMINISTRATOR],
    },
    {
      id: "sites",
      label: "Sites",
      href: "/setup/sites",
      section: "setup",
      icon: "Building2",
      roles: [RoleCode.ADMINISTRATOR],
    },
    {
      id: "suppliers",
      label: "Suppliers",
      href: "/setup/suppliers",
      section: "setup",
      icon: "TrendingUp",
      roles: [RoleCode.ADMINISTRATOR],
    },
    {
      id: "import",
      label: "Import",
      href: "/setup/import",
      section: "setup",
      icon: "Upload",
      roles: [RoleCode.ADMINISTRATOR],
    },
  ];

  const items = allItems
    .filter((item) => item.roles.includes(role))
    .map(({ roles: _roles, ...rest }) => rest);

  const sectionOrder: { key: NavSectionKey; label: string }[] = [
    { key: "stock", label: "Stock" },
    { key: "movement", label: "Movement" },
    { key: "control", label: "Control" },
    { key: "setup", label: "Setup" },
  ];

  const sections = sectionOrder.filter((s) =>
    items.some((item) => item.section === s.key)
  );

  return { sections, items };
}

export function getRoleInitials(role: RoleCode): string {
  switch (role) {
    case RoleCode.ADMINISTRATOR:
      return "A";
    case RoleCode.WAREHOUSE_MANAGER:
      return "WM";
    case RoleCode.STORE_MANAGER:
      return "SM";
    case RoleCode.PHARMACIST:
      return "P";
    case RoleCode.STORE_STAFF:
      return "SS";
  }
}

export function getRoleLabel(role: RoleCode): string {
  switch (role) {
    case RoleCode.ADMINISTRATOR:
      return "Administrator";
    case RoleCode.WAREHOUSE_MANAGER:
      return "Warehouse Manager";
    case RoleCode.STORE_MANAGER:
      return "Store Manager";
    case RoleCode.PHARMACIST:
      return "Pharmacist";
    case RoleCode.STORE_STAFF:
      return "Store Staff";
  }
}
