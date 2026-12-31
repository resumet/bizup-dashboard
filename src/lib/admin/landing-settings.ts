import "server-only";
import { readAdminSetting } from "./settings-storage";
import { createAdminClient } from "@/lib/supabase/admin";
import { landingTags } from "@/lib/course-ad-landings/gtm";

export const landingSettingPath = "bizupclass-net/gtm.json";

export async function getLandingGtm(admin = createAdminClient()) {
  const settings = await readAdminSetting(landingSettingPath, admin);
  if (!settings) return "";
  const id = (settings as { containerId?: unknown }).containerId;
  if (typeof id !== "string" || (id && !landingTags(id))) throw Error("GTM 설정을 확인해 주세요.");
  return id;
}
