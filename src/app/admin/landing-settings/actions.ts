"use server";

import { policyAdmin } from "../landing-policies/access";
import { landingSettingPath } from "@/lib/admin/landing-settings";
import { writeAdminSetting } from "@/lib/admin/settings-storage";
import { parseGtmInput } from "@/lib/course-ad-landings/gtm";

export async function saveLandingGtm(value: string) {
  const admin = await policyAdmin();
  const containerId = typeof value === "string" ? parseGtmInput(value) : null;
  if (containerId === null) return { error: "GTM 컨테이너 ID 한 개를 확인해 주세요." };
  try {
    await writeAdminSetting(landingSettingPath, { containerId }, admin);
    return { containerId };
  } catch {
    return { error: "GTM 설정을 저장하지 못했습니다." };
  }
}
