"use client";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { landingPath, sourceLabel, variantLabel, type Landing, type Variant } from "@/lib/course-ad-landings/model";

export function AdLandingEditor({ courseId, variant, landing, origin, ready }: {
  courseId: string; variant: Variant; landing?: Landing; origin: string; ready: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [campaign, setCampaign] = useState("");
  const [placement, setPlacement] = useState("");
  const router = useRouter();
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const file = form.get("file");
    if (file instanceof File && file.size > 4_000_000) { toast("4MB 이하의 이미지를 선택해 주세요.", {tone:"error"}); return; }
    setBusy(true);
    try {
      const res = await fetch(`/api/course-operations/${courseId}/ad-landings/${variant}`, {method:"POST", body:form});
      if (!res.ok) throw new Error((await res.json()).message);
      toast("저장했습니다."); router.refresh();
    } catch (error) { toast(error instanceof Error ? error.message : "저장하지 못했습니다.", {tone:"error"}); }
    finally { setBusy(false); }
  }
  return <form onSubmit={save} className="space-y-4 rounded-xl border p-5">
    <h2 className="text-lg font-semibold">{variantLabel[variant]} 랜딩</h2>
    <input type="hidden" name="revision" value={landing?.revision || ""} />
    {landing?.image_url && <a href={landing.image_url} target="_blank" rel="noreferrer" className="underline">등록된 상세 이미지 보기</a>}
    <label className="grid gap-2 text-sm">상세 이미지 (JPG·PNG·WEBP, 최대 4MB)
      <input name="file" type="file" required={!landing} accept="image/jpeg,image/png,image/webp" /></label>
    <label className="flex items-center gap-2"><input type="checkbox" name="published" defaultChecked={landing?.published} disabled={!ready} />공개</label>
    {!ready && <p className="text-sm text-muted-foreground">카카오 로그인 연결 후 공개할 수 있습니다.</p>}
    <Button disabled={busy}>{busy ? "저장 중" : "저장"}</Button>
    {landing?.published && <fieldset className="grid gap-3 sm:grid-cols-2">
      <legend className="mb-2 font-medium">광고 링크 만들기</legend>
      <label className="grid gap-1 text-sm">캠페인 (선택)<input className="rounded-md border px-2 py-1" value={campaign} maxLength={160} onChange={e => setCampaign(e.target.value)} /></label>
      <label className="grid gap-1 text-sm">광고 지면 (선택)<input className="rounded-md border px-2 py-1" value={placement} maxLength={160} onChange={e => setPlacement(e.target.value)} /></label>
    </fieldset>}
    {landing?.published && (variant === "google" ? ["google"] : ["naver","kakao"]).map(source => {
      const tracking = new URLSearchParams({utm_source:source, utm_medium:"paid"});
      if (campaign.trim()) tracking.set("utm_campaign",campaign.trim());
      if (placement.trim()) tracking.set("utm_content",placement.trim());
      const url = origin + landingPath(courseId, variant) + "?" + tracking;
      return <div key={source} className="flex flex-wrap items-center gap-3 text-sm">
        <a href={url} target="_blank" rel="noreferrer" className="underline">{sourceLabel[source]} 광고 링크</a>
        <Button type="button" size="sm" variant="outline" onClick={async () => {
          try { await navigator.clipboard.writeText(url); toast("복사했습니다."); } catch { toast("주소를 복사하지 못했습니다.",{tone:"error"}); }
        }}>주소 복사</Button>
      </div>;
    })}
  </form>;
}
