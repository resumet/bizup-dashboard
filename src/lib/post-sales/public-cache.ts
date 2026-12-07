import "server-only";
import { randomUUID } from "node:crypto";
import { revalidateTag, unstable_cache } from "next/cache";
import { notFound } from "next/navigation";
import { cache } from "react";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { cleanSalesCopy, webLink, type SalesPage } from "./model";

const publicPagesTag = "published-post-sales";
const cacheSeconds = 300;
const pageTag = (token: string) => `${publicPagesTag}:${token}`;

async function readPublishedPage(token: string): Promise<SalesPage> {
  const { data, error } = await createAdminClient().from("course_post_sales_pages")
    .select("published,courses!inner(webinar_youtube_live_url)").eq("token", token).eq("public_enabled", true)
    .not("published", "is", null).maybeSingle()
    .overrideTypes<{ published: SalesPage; courses: { webinar_youtube_live_url: string } } | null, { merge: false }>();
  if (error) throw new Error("공개 페이지를 불러오지 못했습니다.");
  if (!data?.published) notFound();
  return cleanSalesCopy({ ...data.published, replayUrl: webLink(data.courses.webinar_youtube_live_url) });
}

export const getPublicSalesPage = cache(async (rawToken: string) => {
  const token = rawToken.toLowerCase();
  if (!z.uuid().safeParse(token).success) notFound();
  const options = { tags: [publicPagesTag, pageTag(token)], revalidate: cacheSeconds };
  let createdGeneration = false;
  const readGeneration = unstable_cache(async () => {
    createdGeneration = true;
    return randomUUID();
  }, [publicPagesTag, "generation", token], options);
  const generation = await readGeneration();
  // A slow read which overlaps unpublishing must only fill the old generation.
  // Next persists a new cache entry asynchronously. Until another lookup can
  // see the generation, avoid attaching a snapshot to it.
  if (createdGeneration && await readGeneration() !== generation) return readPublishedPage(token);
  return unstable_cache(readPublishedPage, [publicPagesTag, generation], options)(token);
});

export function expirePublicSalesPage(publicUrl?: string | null) {
  // Cascading course deletions remove the row that owned the public token.
  const token = publicUrl?.split("/").at(-1)?.toLowerCase();
  const tag = token && z.uuid().safeParse(token).success ? pageTag(token) : publicPagesTag;
  revalidateTag(tag, { expire: 0 });
}
