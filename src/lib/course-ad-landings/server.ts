import "server-only";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { isVariant, signupBase, landingPath, paidLinkQuery, type PaidSource, type Variant } from "./model";

export function landingOrigin() {
  return new URL(process.env.COURSE_AD_LANDING_ORIGIN || "https://bizup-dashboard.vercel.app").origin;
}
export function publicLandingOrigin() {
  return new URL(process.env.COURSE_AD_PUBLIC_ORIGIN || landingOrigin()).origin;
}
export async function publishedAdUrls(courseId: string, workspaceId: string) {
  const { data, error } = await createAdminClient().from("course_ad_landings")
    .select("variant,courses!inner(workspace_id)").eq("course_id", courseId)
    .eq("courses.workspace_id", workspaceId).eq("published", true);
  if (error) throw new Error("공개 광고 랜딩 주소를 불러오지 못했습니다.");
  const variants = new Set(data.map(row => row.variant));
  const url = (variant: Variant, source: PaidSource) => variants.has(variant)
    ? publicLandingOrigin() + landingPath(courseId, variant) + "?" + paidLinkQuery(source) : "";
  return { google: url("google", "google"), kakao: url("domestic", "kakao"), naver: url("domestic", "naver") };
}

export function kakaoReady() {
  return Boolean(process.env.COURSE_AD_KAKAO_REST_KEY && process.env.COURSE_AD_KAKAO_CLIENT_SECRET);
}
export async function publicLanding(courseId: string, variant: string) {
  if (!z.uuid().safeParse(courseId).success || !isVariant(variant)) return null;
  const { data, error } = await createAdminClient().from("course_ad_landings")
    .select("signup_url,signup_source,cover_image_url,image_url,additional_images,youtube_url,notice,courses!inner(name,instructor_name,free_webinar_at,landing_page_link)").eq("course_id", courseId).eq("variant", variant)
    .eq("published", true).maybeSingle();
  if (error) throw new Error("랜딩페이지를 불러오지 못했습니다.");
  if (!data) return null;
  const course = Array.isArray(data.courses) ? data.courses[0] : data.courses;
  return { signupUrl: signupBase(data.signup_url || course.landing_page_link), signupSource: data.signup_source,
    coverUrl: data.cover_image_url, instructorName: course.instructor_name, webinarAt: course.free_webinar_at,
    images: [data.image_url, ...data.additional_images] as string[], youtubeUrl: data.youtube_url as string, notice: String(data.notice), name: String(course.name) };
}
