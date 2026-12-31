import { landingPolicies } from "@/lib/landing-policies";

export function CompanyFooter() {
  return (
    <footer className="space-y-3 border-t bg-gray-100 px-5 py-6 text-sm leading-6 text-gray-700">
      <strong className="text-base text-gray-900">비즈업클래스</strong>
      <div className="space-y-3">
        <p>(주)비즈업클래스 | 대표자명: 권정인 | 사업자등록번호: 160-86-03472 | 연락처: 010-2975-7490</p>
        <p>주소: 서울특별시 강남구 테헤란로 25길 6-9, 4층 409호 | 통신판매업신고번호 제 2025-서울강남-06596호</p>
      </div>
      <nav aria-label="서비스 정책" className="flex flex-wrap gap-x-5 gap-y-2">
        {landingPolicies.map(policy => <a key={policy.slug} className="underline underline-offset-4" href={"/public/policies/" + policy.slug} target="_blank" rel="noreferrer">{policy.title}</a>)}
      </nav>
    </footer>
  );
}
