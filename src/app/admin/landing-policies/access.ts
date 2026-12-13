import "server-only";
import { redirect, notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthenticatedUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { isSuperAdminEmail } from "@/lib/admin/access";

export async function policyAdmin() {
  const user = await getAuthenticatedUser(await createClient());
  if (!user) redirect("/login");
  const admin = createAdminClient();
  if (!isSuperAdminEmail(user.email)) {
    const { data, error } = await admin.from("workspace_members").select("role")
      .eq("user_id", user.id).eq("role", "super_admin").limit(1).maybeSingle();
    if (error) throw error;
    if (!data) notFound();
  }
  return admin;
}
