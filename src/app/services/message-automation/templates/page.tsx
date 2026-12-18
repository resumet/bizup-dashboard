import { createHash } from "node:crypto";
import { BackLink } from "@/components/layout/back-link";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { TemplateManager } from "@/components/address-books/template-manager";
import { Button } from "@/components/ui/button";
import { getAuthenticatedUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { templateMembership } from "@/lib/messages/template-membership";

async function allTemplateRows<T>(read: (from: number, to: number) => PromiseLike<{
  data: T[] | null; error: { message: string } | null;
}>) {
  const rows: T[] = [];
  const size = 500;
  for (let from = 0; ; from += size) {
    const { data, error } = await read(from, from + size - 1);
    if (error) return { data: null, error };
    rows.push(...(data ?? []));
    if (!data || data.length < size) return { data: rows, error: null };
  }
}

export default async function MessageTemplatesPage({ searchParams }: {
  searchParams: Promise<{ template?: string | string[]; workspace?: string | string[] }>;
}) {
  const supabase = await createClient();
  const user = await getAuthenticatedUser(supabase);
  if (!user) redirect("/login");

  const { template, workspace } = await searchParams;
  const scope = Array.isArray(workspace) ? "" : workspace;
  const { data: membership, error: membershipError } = await templateMembership(supabase, user.id, scope);
  if (scope !== undefined && !membership) {
    return <main className="mx-auto max-w-3xl space-y-4 px-5 py-10">
      <h1 className="text-xl font-semibold">템플릿 관리</h1>
      <p role="status">{membershipError ? "워크스페이스 권한을 확인하지 못했습니다." : "이 워크스페이스의 템플릿을 열 수 없습니다."}</p>
      <Link className="underline" href="/services/message-automation/templates">템플릿 목록으로</Link>
    </main>;
  }
  let query = supabase
    .from("message_templates")
    .select(
      "id,name,template_code,send_type,applicant_variable,course_variable,variable_names,is_system,created_at",
    );
  if (scope !== undefined && membership) query = query.or(`workspace_id.is.null,workspace_id.eq.${membership.workspace_id}`);
  query = query.order("is_system", { ascending: false }).order("created_at", { ascending: false }).order("id");
  const [{ data, error }, previews] = await Promise.all([
    allTemplateRows((from, to) => query.range(from, to)),
    membership ? allTemplateRows((from, to) => supabase
        .from("message_template_previews")
        .select("template_id,body")
        .eq("workspace_id", membership.workspace_id).order("template_id").range(from, to))
    : { data: null, error: membershipError ?? { message: "워크스페이스 권한을 확인해 주세요." } },
  ]);
  const selected = typeof template === "string" && /^[a-f0-9]{64}$/.test(template)
    ? data?.find(row => createHash("sha256").update(row.id, "utf8").digest("hex") === template) : undefined;
  const previewBodies = new Map(
    (previews.data ?? []).map((preview) => [preview.template_id, preview.body]),
  );

  return (
    <main className="min-h-screen">
      <header className="border-b">
        <div className="mx-auto flex h-18 max-w-[1900px] items-center px-5 lg:px-8">
          <Button variant="ghost" size="sm" asChild>
            <BackLink href="/services/message-automation"><ArrowLeft /> 뒤로가기</BackLink>
          </Button>
          <div className="mx-3 h-5 w-px bg-border" />
          <span className="font-semibold">템플릿 관리</span>
        </div>
      </header>
      <div className="mx-auto max-w-[1900px] px-5 py-10 lg:px-8">
        <TemplateManager
          key={JSON.stringify([scope, template])}
          initialTemplateId={selected?.id}
          missingTarget={template !== undefined && !selected && !error}
          workspaceId={scope !== undefined ? membership?.workspace_id : undefined}
          templates={(data ?? []).map((template) => ({
            ...template,
            preview_body: previewBodies.get(template.id) ?? "",
          }))}
          loadError={error?.message}
          previewLoadError={previews.error ? "미리보기 본문을 불러오지 못했습니다. 본문 설정에서 다시 확인해 주세요." : undefined}
        />
      </div>
    </main>
  );
}
