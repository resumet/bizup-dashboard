import "server-only";
import type { createAdminClient } from "@/lib/supabase/admin";

export async function excludedDomains(admin: ReturnType<typeof createAdminClient>): Promise<string[]> {
  const { data, error } = await admin.from("email_domain_policy")
    .select("domains").eq("singleton", true).single();
  if (error || !Array.isArray(data?.domains)) throw new Error("발송 제외 도메인을 확인하지 못했습니다.");
  return data.domains;
}
