"use server";

import { policyAdmin } from "../landing-policies/access";
import { defaultExcludedDomains, parseDomains } from "@/lib/email-nurturing/domains";

export async function saveDomains(value: string) {
  const admin = await policyAdmin();
  if (typeof value !== "string") return { error: "입력값을 확인해 주세요." };
  let domains: string[];
  try {
    domains = parseDomains(value);
    if (defaultExcludedDomains.some(domain => !domains.includes(domain)))
      return { error: "카카오, 다음, 한메일, 네이트 도메인은 필수 제외 대상입니다." };
  } catch (error) {
    return { error: (error as Error).message };
  }
  const { data, error } = await admin.from("email_domain_policy").update({ domains })
    .eq("singleton", true).select("domains").single();
  if (error || !data) return { error: "제외 도메인을 저장하지 못했습니다." };
  return { domains };
}
