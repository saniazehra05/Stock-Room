import { AsyncLocalStorage } from "node:async_hooks";

const organizationContext = new AsyncLocalStorage<string>();

export function getCurrentOrganizationId(): string | undefined {
  return organizationContext.getStore();
}

export function enterOrganization(organizationId: string): void {
  organizationContext.enterWith(organizationId);
}

export function runWithOrganization<T>(
  organizationId: string,
  callback: () => T
): T {
  return organizationContext.run(organizationId, callback);
}
