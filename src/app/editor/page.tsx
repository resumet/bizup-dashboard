import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { EditorFrame } from "./editor-frame";

export default async function PageMakerEditorPage({ searchParams }: { searchParams: Promise<{ courseId?: string }> }) {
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

  const { courseId } = await searchParams;
  const src = "/editor/index.html" + (courseId ? "?courseId=" + encodeURIComponent(courseId) : "");
  return <main className="h-dvh w-full overflow-hidden"><EditorFrame src={src} /></main>;
}
