import { redirect } from "next/navigation";
import { getSessionUser, SessionUser } from "./auth";
import { hasPermission, Permission } from "./rbac";

export async function requirePageUser(permission?: Permission): Promise<{
  user: SessionUser;
  forbidden: boolean;
}> {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login?reason=signed_out");
  }
  if (user.mustChangePassword) {
    redirect("/set-password");
  }
  if (permission && !hasPermission(user.role, permission)) {
    return { user, forbidden: true };
  }
  return { user, forbidden: false };
}
