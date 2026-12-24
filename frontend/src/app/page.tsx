import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { getDefaultHomePath } from "@/lib/rbac";

export default async function RootPage() {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login");
  }
  if (user.mustChangePassword) {
    redirect("/set-password");
  }
  redirect(getDefaultHomePath(user.role));
}
