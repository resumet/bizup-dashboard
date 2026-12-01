import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { webLink } from "@/lib/post-sales/model";
import { createAdminClient } from "@/lib/supabase/admin";

export async function CoursePaymentGuideLink({ courseId, workspaceId }: { courseId: string; workspaceId: string }) {
  const { data, error } = await createAdminClient().from("course_post_sales_pages")
    .select("public_url,public_enabled,courses!inner(workspace_id)")
    .eq("course_id", courseId).eq("courses.workspace_id", workspaceId).maybeSingle();
  const publishedUrl = webLink(data?.public_url ?? "");
  const url = publishedUrl ? new URL(publishedUrl) : null;
  url?.searchParams.set("view", "payment");
  return <div className="grid min-w-0 gap-2">
    <Label htmlFor="course-payment-guide-url">결제 안내 링크</Label>
    <div className="flex min-w-0 items-center gap-2">
      <Input id="course-payment-guide-url" className="h-10 min-w-0 flex-1" readOnly value={url?.href ?? ""}
        placeholder={error ? "주소를 불러오지 못했습니다." : "사후 세일즈 페이지를 공개하면 생성됩니다."} />
      {url && data?.public_enabled ? <Button asChild variant="outline">
        <a href={url.href} target="_blank" rel="noopener noreferrer">바로가기</a>
      </Button> : <Button type="button" variant="outline" disabled>{url ? "공개 중지" : "바로가기"}</Button>}
    </div>
  </div>;
}
