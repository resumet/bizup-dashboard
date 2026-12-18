import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

export async function templateMembership(client: SupabaseClient, userId: string, workspace?: string | null) {
  let query = client.from("workspace_members").select("workspace_id").eq("user_id", userId);
  if (workspace != null) {
    if (!z.uuid().safeParse(workspace).success) return { data: null, error: null };
    query = query.eq("workspace_id", workspace);
  }
  return query.limit(1).maybeSingle();
}
