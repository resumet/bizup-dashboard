import "server-only";
import { z } from "zod";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { requireWorkTaskContext } from "@/lib/work-tasks/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { saveCourseDocumentSchema } from "@/lib/course-documents/validation";
import type { CourseDocumentBlock } from "@/lib/course-documents/types";
import { isSameOriginRequest } from "@/lib/course-intake/auth";

export const guideTable = "workspace_guide_pages";
export const guideBucket = "guide-page-images";
export const guideContext = requireWorkTaskContext;
export async function guidePageContext() {
  try { return await guideContext(); }
  catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") redirect("/login");
    if (error instanceof Error && ["FORBIDDEN", "PERSONNEL_INACTIVE"].includes(error.message)) notFound();
    throw error;
  }
}
export const guideId = z.uuid();
export const guideInput = saveCourseDocumentSchema.extend({
  version: z.number().int().nonnegative(),
  shareCard: z.object({
    title: z.string().trim().max(200), description: z.string().trim().max(500),
    imagePath: z.string().max(150).nullable(),
  }).optional(),
}).refine(value => value.content.length > 0, "문서 본문을 입력해 주세요.");

export class GuideError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export async function guideMutationContext(request: Request) {
  if (!isSameOriginRequest(request)) throw new GuideError("요청 출처를 확인해 주세요.", 403);
  return guideContext();
}

export function guideFailure(error: unknown) {
  if (error instanceof GuideError) return Response.json({ message: error.message }, { status: error.status });
  if (error instanceof z.ZodError || error instanceof SyntaxError)
    return Response.json({ message: error instanceof z.ZodError ? error.issues[0]?.message : "입력 형식을 확인해 주세요." }, { status: 400 });
  if (error instanceof Error && error.message === "UNAUTHORIZED") return Response.json({ message: "로그인이 필요합니다." }, { status: 401 });
  if (error instanceof Error && ["PERSONNEL_INACTIVE", "FORBIDDEN"].includes(error.message))
    return Response.json({ message: "안내 문서 관리 권한이 없습니다." }, { status: 403 });
  console.error("guide_page_failed", error instanceof Error ? error.name : "DatabaseError");
  return Response.json({ message: "안내 문서를 처리하지 못했습니다." }, { status: 500 });
}

export const findPublicGuide = cache(async (token: string) => {
  if (!guideId.safeParse(token).success) return null;
  const { data, error } = await createAdminClient().from(guideTable).select("title,content,version,share_title,share_description,share_image_path")
    .eq("share_token", token).eq("share_enabled", true).maybeSingle();
  if (error) throw error;
  return data && { title: data.title as string, content: data.content as CourseDocumentBlock[], version: Number(data.version),
    shareCard: { title: data.share_title as string, description: data.share_description as string, imagePath: data.share_image_path as string | null } };
});
