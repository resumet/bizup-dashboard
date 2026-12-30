import Link from "next/link";
import { notFound } from "next/navigation";
import { salesContext } from "@/lib/post-sales/server";
import { freeChatUrl, isVariant, variantLabel } from "@/lib/course-ad-landings/model";
import { kakaoReady } from "@/lib/course-ad-landings/server";
import { AdLandingEditor } from "@/components/course-operations/ad-landing-editor";

export default async function EditAdLanding({params}:{params:Promise<{courseId:string;variant:string}>}) {
  const {courseId,variant} = await params;
  if (!isVariant(variant)) notFound();
  const {course,admin} = await salesContext(courseId);
  const {data,error} = await admin.from("course_ad_landings").select("variant,image_url,additional_images,notice,published,revision")
    .eq("course_id",courseId).eq("variant",variant).maybeSingle();
  if (error) throw new Error("랜딩페이지를 불러오지 못했습니다.");
  return <main className="mx-auto flex max-w-6xl flex-col gap-5 px-4 py-6 lg:h-[calc(100dvh-4rem)]">
    <Link href={`/services/course-operations/${courseId}/ad-landings`} className="text-sm underline">광고 랜딩·신청자 목록</Link>
    <h1 className="text-2xl font-semibold">{course.name} · {variantLabel[variant]} 랜딩 제작</h1>
    <AdLandingEditor {...{courseId,variant}} name={course.name} landing={data || undefined} ready={kakaoReady()}
      previewChat={freeChatUrl(course.free_kakao_room_1_link, course.free_kakao_room_2_link)} />
  </main>;
}
