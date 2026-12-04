import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { FreeStudentsError } from "./server";
import type { RequiredPhoneSalesContact } from "./phone-sales";

export async function loadRequiredContacts(admin: ReturnType<typeof createAdminClient>, workspaceId: string) {
  const contacts: RequiredPhoneSalesContact[] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await admin.from("required_phone_sales_contacts").select("name,phone")
      .eq("workspace_id", workspaceId).order("phone").range(offset, offset + 499);
    if (error) throw new FreeStudentsError("필수 포함 명단을 불러오지 못했습니다.", 500);
    contacts.push(...data);
    if (data.length < 500) return contacts;
  }
}
