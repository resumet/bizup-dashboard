import { redirect } from "next/navigation";
import { AdDashboard } from "@/components/ad-performance/ad-dashboard";
import { getAuthenticatedUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";

export default async function Page() {
  if (!(await getAuthenticatedUser(await createClient()))) redirect("/login");
  return <AdDashboard />;
}
