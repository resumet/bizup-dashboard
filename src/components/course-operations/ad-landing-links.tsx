"use client";
import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { landingPath, sourceLabel, type Variant } from "@/lib/course-ad-landings/model";

type LinkProps = { courseId: string; variant: Variant; origin: string };
type Source = "google" | "kakao" | "naver";
const sources: Record<Variant, Source[]> = { google: ["google"], domestic: ["kakao", "naver"] };

function TrackingRow({ courseId, variant, origin, source }: LinkProps & { source: Source }) {
  const [campaign, setCampaign] = useState(variant === "domestic" ? "domestic" : "bizupcalss");
  const [placement, setPlacement] = useState<string>(source);
  const tracking = new URLSearchParams({ utm_source: source, utm_medium: "paid" });
  if (campaign.trim()) tracking.set("utm_campaign", campaign.trim());
  if (placement.trim()) tracking.set("utm_content", placement.trim());
  const url = origin + landingPath(courseId, variant) + "?" + tracking;
  const openLabel = sourceLabel[source] + " UTM 랜딩페이지 바로가기";
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      toast("복사했습니다.");
    } catch {
      toast("주소를 복사하지 못했습니다.", { tone: "error" });
    }
  }
  return <div role="group" aria-label={sourceLabel[source] + " UTM"} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto_auto] items-end gap-2">
    <label className="grid min-w-0 gap-1 text-sm">캠페인
      <input className="h-9 min-w-0 rounded-md border px-2" maxLength={160} value={campaign} onChange={event => setCampaign(event.target.value)} />
    </label>
    <label className="grid min-w-0 gap-1 text-sm">광고지면
      <input className="h-9 min-w-0 rounded-md border px-2" maxLength={160} value={placement} onChange={event => setPlacement(event.target.value)} />
    </label>
    <Button asChild size="icon-sm" variant="outline">
      <a href={url} target="_blank" rel="noreferrer" aria-label={openLabel} title={openLabel}><ExternalLink aria-hidden="true" /></a>
    </Button>
    <Button type="button" size="sm" variant="outline" aria-label={sourceLabel[source] + " 주소 복사"} onClick={copy}>주소 복사</Button>
  </div>;
}

export function AdLandingLinks(props: LinkProps) {
  return <fieldset className="min-w-0 space-y-3">
    <legend className="mb-2 font-medium">UTM 생성</legend>
    {sources[props.variant].map(source => <TrackingRow key={source} {...props} source={source} />)}
  </fieldset>;
}
