import { redirect } from "next/navigation";
import { getAuthenticatedUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { Sandbox } from "@/features/document-editor-v2/sandbox";

export default async function TiptapPage() {
  const user = await getAuthenticatedUser(await createClient());
  if (!user) redirect("/login");
  return <Sandbox account={user.id} />;
}
