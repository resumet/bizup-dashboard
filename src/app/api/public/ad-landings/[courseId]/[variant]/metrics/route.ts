import { z } from "zod";
import { isVariant, paidSources } from "@/lib/course-ad-landings/model";
import { createAdminClient } from "@/lib/supabase/admin";
import { landingOrigin, publicLandingOrigin } from "@/lib/course-ad-landings/server";

export async function POST(request:Request,{params}:{params:Promise<{courseId:string;variant:string}>}) {
  const { courseId,variant } = await params;
  const origin = request.headers.get("origin");
  if (!origin || ![landingOrigin(),publicLandingOrigin()].includes(origin) || request.headers.get("sec-fetch-site") === "cross-site")
    return new Response(null,{status:403});
  const query = new URL(request.url).searchParams;
  const event = query.get("event");
  const source = isVariant(variant) && paidSources[variant].find(key=>key===query.get("source"));
  if (!z.uuid().safeParse(courseId).success || !source || (event !== "visit" && event !== "click"))
    return new Response(null,{status:400});
  const {error} = await createAdminClient().rpc("record_landing_metric",{p_course:courseId,p_source:source,p_event:event});
  if (error) console.error("랜딩 성과 기록 실패",error.code);
  return new Response(null,{status:error ? 500 : 204});
}
