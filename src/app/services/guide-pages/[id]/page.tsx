import { notFound, redirect } from "next/navigation";
import { GuideEditor } from "@/components/guide-pages/guide-editor";
import { guidePageContext, guideId, guideTable } from "@/lib/guide-pages/server";

export default async function GuideEditorPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ new?: string; mode?: string }>;
}) {
  const { id } = await params;
  const { admin, workspaceId } = await guidePageContext();
  if (!guideId.safeParse(id).success) notFound();
  const { data, error } = await admin.from(guideTable).select("title,content,editor_mode,html_source,version,share_enabled,share_token,share_revision,share_title,share_description,share_image_path")
    .eq("workspace_id", workspaceId).eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) {
    const query = await searchParams;
    if (query.new === "1") {
      if (query.mode !== "rich" && query.mode !== "html") redirect("/services/guide-pages");
      return <GuideEditor key={id} id={id} mode={query.mode} />;
    }
    notFound();
  }
  return <GuideEditor key={id} id={id} mode={data.editor_mode} page={{
    title: data.title, content: data.content, html: data.html_source, version: data.version,
    shareCard: { title: data.share_title, description: data.share_description, imagePath: data.share_image_path },
    share: { enabled: data.share_enabled, token: data.share_token ?? "", revision: data.share_revision },
  }} />;
}
