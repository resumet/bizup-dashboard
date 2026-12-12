import "server-only";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { decryptAdminSetting, encryptAdminSetting, readAdminSetting, writeAdminSetting } from "./settings-storage";

export const courseChatFormConfigSchema = z.strictObject({
  url: z.string().trim().min(1).max(2048),
  secret: z.string().min(32).max(512).regex(/^\S+$/u),
});
export type CourseChatFormConfig = z.infer<typeof courseChatFormConfigSchema>;
const storedConfig = z.strictObject({ encrypted: z.string().min(1) });

function configPath(workspaceId: string) {
  return `course-chat-forms/${z.uuid().parse(workspaceId)}.json`;
}

export async function loadCourseChatFormConfig(workspaceId: string, admin = createAdminClient()) {
  const path = configPath(workspaceId);
  const data = await readAdminSetting(path, admin);
  if (data === null) return null;
  const { encrypted } = storedConfig.parse(data);
  return courseChatFormConfigSchema.parse(JSON.parse(decryptAdminSetting(encrypted, path)));
}

export async function isCourseChatFormConfigured(workspaceId: string) {
  return (await loadCourseChatFormConfig(workspaceId)) !== null;
}

export async function saveCourseChatFormConfig(workspaceId: string, config: CourseChatFormConfig, admin = createAdminClient()) {
  const path = configPath(workspaceId);
  const encrypted = encryptAdminSetting(JSON.stringify(courseChatFormConfigSchema.parse(config)), path);
  await writeAdminSetting(path, { encrypted }, admin);
}
