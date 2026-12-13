"use server";
import { landingPolicies } from "@/lib/landing-policies";
import { policyAdmin } from "./access";

export async function savePolicy(slug: string, revision: string, body: string) {
  const admin = await policyAdmin();
  if (!landingPolicies.some(policy => policy.slug === slug) || typeof body !== "string" || !body.trim()) {
    return { error: "문서 본문을 입력해 주세요." };
  }
  const nextRevision = crypto.randomUUID();
  const { data, error } = await admin.from("landing_policy_documents")
    .update({ body, revision: nextRevision }).eq("slug", slug).eq("revision", revision)
    .select("revision").maybeSingle();
  if (error) return { error: "저장하지 못했습니다. 다시 시도해 주세요." };
  if (!data) return { error: "다른 관리자가 수정했습니다. 작성한 내용을 복사하고 새로고침해 주세요." };
  return { revision: nextRevision };
}
