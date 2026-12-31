import Link from "next/link";
import { notFound } from "next/navigation";
import { salesContext } from "@/lib/post-sales/server";
import { freeChatUrl, isVariant, variantLabel } from "@/lib/course-ad-landings/model";
import { kakaoReady } from "@/lib/course-ad-landings/server";
import { AdLandingEditor } from "@/components/course-operations/ad-landing-editor";

export default async function EditAdLanding({params,searchParams}:{params:Promise<{courseId:string;variant:string}>;searchParams:Promise<{copy?:string}>}) {
  const {courseId,variant} = await params;
  if (!isVariant(variant)) notFound();
  const {course,admin} = await salesContext(courseId);
  const copying = variant === "google" && (await searchParams).copy === "domestic";
  const {data,error} = await admin.from("course_ad_landings").select("variant,signup_url,signup_source,cover_image_url,image_url,additional_images,youtube_url,notice,published,revision")
    .eq("course_id",courseId).in("variant",copying ? ["domestic","google"] : [variant]);
  if (error) throw new Error("랜딩페이지를 불러오지 못했습니다.");
  const target = data.find(row => row.variant === variant);
  const source = copying ? data.find(row => row.variant === "domestic") : target;
  if (copying && !source) notFound();
  const landing = source && { ...source, variant, revision: target?.revision ?? "", published: target?.published ?? false };
  return <main className="mx-auto flex max-w-6xl flex-col gap-5 px-4 py-6">
    <Link href={`/services/course-operations/${courseId}/ad-landings`} className="text-sm underline">광고 랜딩·신청자 목록</Link>
    <h1 className="text-2xl font-semibold">{course.name} · {variantLabel[variant]} 랜딩 제작</h1>
    <AdLandingEditor key={copying ? "copy" : variant} {...{courseId,variant,copying}} courseLanding={course.landing_page_link} name={course.name} instructorName={course.instructor_name} webinarAt={course.free_webinar_at} landing={landing} ready={kakaoReady()}
      previewChat={freeChatUrl(course.free_kakao_room_1_short_link)} />
  </main>;
}
