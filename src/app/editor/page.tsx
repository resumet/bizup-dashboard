import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export default async function PageMakerEditorPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=%2Feditor%2F");

  const { data: memberships, error } = await supabase
    .from("workspace_members")
    .select("workspace_id")
    .eq("user_id", user.id)
    .limit(1);
  if (error || !memberships?.length) {
    return <main className="mx-auto max-w-xl p-8"><h1 className="text-xl font-semibold">접근 권한이 없습니다</h1></main>;
  }

  return <main className="h-dvh w-full overflow-hidden"><iframe title="강의 상세페이지 편집기" src="/editor/index.html" className="h-full w-full border-0" /></main>;
}
