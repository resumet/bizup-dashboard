import { landingPolicies } from "@/lib/landing-policies";
import { PolicyEditor } from "./editor";
import { policyAdmin } from "./access";

export default async function LandingPoliciesPage() {
  const admin = await policyAdmin();
  const { data, error } = await admin.from("landing_policy_documents").select("slug,body,revision");
  if (error) throw error;
  return <main className="mx-auto max-w-4xl space-y-4 p-6">
    <h1 className="text-2xl font-bold">랜딩 정책 관리</h1>
    {landingPolicies.map(policy => {
      const row = data.find(item => item.slug === policy.slug);
      if (!row) throw new Error("정책 문서를 찾을 수 없습니다.");
      return <PolicyEditor key={policy.slug} {...policy} body={row.body} revision={row.revision} />;
    })}
  </main>;
}
