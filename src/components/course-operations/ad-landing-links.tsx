"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { landingPath, sourceLabel, type Variant } from "@/lib/course-ad-landings/model";

export function AdLandingLinks({courseId,variant,origin}:{courseId:string;variant:Variant;origin:string}) {
  const [campaign,setCampaign] = useState("");
  const [placement,setPlacement] = useState("");
  return <div className="space-y-3">
    <fieldset className="grid gap-3 sm:grid-cols-2">
      <legend className="mb-2 font-medium">광고 링크 만들기</legend>
      <label className="grid gap-1 text-sm">캠페인 (선택)<input className="rounded-md border px-2 py-1" value={campaign} maxLength={160} onChange={e => setCampaign(e.target.value)} /></label>
      <label className="grid gap-1 text-sm">광고 지면 (선택)<input className="rounded-md border px-2 py-1" value={placement} maxLength={160} onChange={e => setPlacement(e.target.value)} /></label>
    </fieldset>
    {(variant === "google" ? ["google"] : ["naver","kakao"]).map(source => {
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
  </div>;
}
