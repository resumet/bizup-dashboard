import { policyAdmin } from "../landing-policies/access";
import { excludedDomains } from "@/lib/email-nurturing/domain-policy";
import { DomainForm } from "./domain-form";

export default async function EmailSettings() {
  const admin = await policyAdmin();
  const domains = await excludedDomains(admin).catch(() => null);
  return <main className="mx-auto max-w-3xl space-y-6 px-5 py-8">
    <h1 className="text-2xl font-bold">이메일 육성 설정</h1>
    {domains ? <DomainForm initial={domains} /> :
      <p role="alert">설정을 불러오지 못했습니다. <a className="underline" href="/admin/email-nurturing">다시 시도</a></p>}
  </main>;
}
