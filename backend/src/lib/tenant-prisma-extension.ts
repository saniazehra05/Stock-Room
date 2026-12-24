import { Prisma } from "@prisma/client";
import { getCurrentOrganizationId } from "./tenant-context";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function addOrganizationToCreate(value: unknown, organizationId: string): unknown {
  if (Array.isArray(value)) {
    return value.map((record) => addOrganizationToCreate(record, organizationId));
  }
  if (!isRecord(value)) return value;

  const record: Record<string, unknown> = { ...value, organizationId };
  for (const [key, nested] of Object.entries(value)) {
    if (key === "create") {
      record[key] = addOrganizationToCreate(nested, organizationId);
    } else if (key === "createMany" && isRecord(nested)) {
      record[key] = {
        ...nested,
        data: addOrganizationToCreate(nested.data, organizationId),
      };
    } else if (key === "upsert") {
      const mapUpsert = (upsert: unknown) =>
        isRecord(upsert)
          ? {
              ...upsert,
              create: addOrganizationToCreate(upsert.create, organizationId),
            }
          : upsert;
      record[key] = Array.isArray(nested) ? nested.map(mapUpsert) : mapUpsert(nested);
    }
  }
  return record;
}

function isAllowedWithoutOrganization(
  model: string,
  operation: string,
  args: Record<string, unknown>
): boolean {
  if (model === "Role") return true;
  const where = isRecord(args.where) ? args.where : {};

  return (
    (model === "Organization" && operation === "findUnique" && typeof where.code === "string") ||
    (model === "Session" &&
      operation === "findUnique" &&
      typeof where.tokenHash === "string") ||
    (model === "Session" &&
      operation === "deleteMany" &&
      typeof where.tokenHash === "string")
  );
}

export const tenantPrismaExtension = Prisma.defineExtension({
  query: {
    $allModels: {
      async $allOperations(context) {
        const { model, operation, query } = context;
        const args = context.args as unknown as Record<string, unknown>;
        if (model === "Role") return query(args);

        const organizationId = getCurrentOrganizationId();
        const mutableArgs = args as unknown as Record<string, unknown>;
        if (!organizationId) {
          if (isAllowedWithoutOrganization(model, operation, mutableArgs)) return query(args);
          throw new Error("Organization context is required for this database operation.");
        }

        const scopedArgs: Record<string, unknown> = { ...mutableArgs };
        const organizationFilter =
          model === "Organization" ? { id: organizationId } : { organizationId };

        if (operation === "create" || operation.startsWith("createMany")) {
          scopedArgs.data = addOrganizationToCreate(scopedArgs.data, organizationId);
        } else if (operation === "upsert") {
          scopedArgs.where = { AND: [scopedArgs.where || {}, organizationFilter] };
          scopedArgs.create = addOrganizationToCreate(scopedArgs.create, organizationId);
          scopedArgs.update = addOrganizationToCreate(scopedArgs.update, organizationId);
        } else if (operation.startsWith("update")) {
          scopedArgs.where = { AND: [scopedArgs.where || {}, organizationFilter] };
          scopedArgs.data = addOrganizationToCreate(scopedArgs.data, organizationId);
        } else if (
          operation.startsWith("find") ||
          operation === "count" ||
          operation === "aggregate" ||
          operation === "groupBy" ||
          operation.startsWith("delete")
        ) {
          scopedArgs.where = { AND: [scopedArgs.where || {}, organizationFilter] };
        }

        return query(scopedArgs as typeof context.args);
      },
    },
  },
});
