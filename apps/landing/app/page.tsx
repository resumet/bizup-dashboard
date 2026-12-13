import { CompanyFooter } from "@/components/course-operations/company-footer";
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { landingPath, variantLabel, type PublicLandingSummary } from "@/lib/course-ad-landings/model";
import { getPublicData } from "../backend";

export default async function Home() {
  const landings = await getPublicData<PublicLandingSummary[]>("ad-landings");
  if (!landings) throw new Error("공개 랜딩 목록을 불러오지 못했습니다.");
  return <div className="mx-auto max-w-2xl">
    <main className="px-5 py-10">
      <h1 className="mb-6 text-2xl font-bold">전체 랜딩페이지 ({landings.length.toLocaleString("ko-KR")}개)</h1>
      {landings.length ? <ul className="divide-y border-y">
        {landings.map(landing => <li key={landing.courseId + landing.variant}>
          <Link className="flex items-center justify-between gap-4 rounded-sm px-2 py-4 hover:bg-muted focus-visible:outline-2"
            href={landingPath(landing.courseId, landing.variant)}>
            <span className="grid gap-1">
              <span className="font-semibold">{landing.name}</span>
              <span className="text-sm text-muted-foreground">{variantLabel[landing.variant]}</span>
            </span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          </Link>
        </li>)}
      </ul> : <p className="py-6 text-muted-foreground">현재 공개된 랜딩페이지가 없습니다.</p>}
    </main>
    <CompanyFooter />
  </div>;
}
