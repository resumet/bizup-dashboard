"use client";

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { AdLandingContent } from "@/components/course-operations/ad-landing-content";

const draft = z.object({
  signupHref:z.string().optional(), name:z.string(), images:z.array(z.string()), coverUrl:z.string(), notice:z.string(),
  instructorName:z.string().nullish(), webinarAt:z.string().nullish(), youtubeUrl:z.string(), ready:z.boolean(),
});
const subscribe = () => () => {};
function snapshot() {
  try { return sessionStorage.getItem("ad-landing-preview") ?? ""; }
  catch { return ""; }
}
export default function LandingPreview() {
  const raw = useSyncExternalStore(subscribe,snapshot,()=>null);
  if (raw === null) return null;
  let value: unknown;
  try { value = JSON.parse(raw); } catch { value = null; }
  const result = draft.safeParse(value);
  if (!result.success) return <p className="p-6">랜딩 제작 화면에서 미리보기를 다시 열어 주세요.</p>;
  return <AdLandingContent {...result.data} popupPreview />;
}
