import "server-only";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { isVariant } from "./model";

export function landingOrigin() {
  return new URL(process.env.COURSE_AD_LANDING_ORIGIN || "https://bizup-dashboard.vercel.app").origin;
}
export function publicLandingOrigin() {
  return new URL(process.env.COURSE_AD_PUBLIC_ORIGIN || landingOrigin()).origin;
}
export function kakaoReady() {
  return Boolean(process.env.COURSE_AD_KAKAO_REST_KEY && process.env.COURSE_AD_KAKAO_CLIENT_SECRET);
}
export async function publicLanding(courseId: string, variant: string) {
  if (!z.uuid().safeParse(courseId).success || !isVariant(variant)) return null;
  const { data, error } = await createAdminClient().from("course_ad_landings")
    .select("image_url,additional_images,notice,courses!inner(name)").eq("course_id", courseId).eq("variant", variant)
    .eq("published", true).maybeSingle();
  if (error) throw new Error("랜딩페이지를 불러오지 못했습니다.");
  if (!data) return null;
  const course = Array.isArray(data.courses) ? data.courses[0] : data.courses;
  return { images: [data.image_url, ...data.additional_images] as string[], notice: String(data.notice), name: String(course.name) };
}
