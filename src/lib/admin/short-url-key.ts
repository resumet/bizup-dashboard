import "server-only";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { decryptAdminSetting, encryptAdminSetting, readAdminSetting, writeAdminSetting } from "./settings-storage";

const PATH = "short-url-api-key.json";
const PURPOSE = "short-url-api-key:v1";
export const shortUrlKeySchema = z.object({ apiKey: z.string().trim().min(1, "API 키를 입력해 주세요.").max(4096, "API 키는 4,096자 이하여야 합니다.").regex(/^\S+$/, "API 키에 공백을 포함할 수 없습니다.") });

export function encryptShortUrlKey(value: string) {
  return encryptAdminSetting(value, PURPOSE);
}

export function decryptShortUrlKey(value: string) {
  return decryptAdminSetting(value, PURPOSE);
}

const recordSchema = z.object({ encryptedKey: z.string().min(1), updatedAt: z.string().datetime() });
async function readRecord(admin = createAdminClient()) {
  const data = await readAdminSetting(PATH, admin);
  return data === null ? null : recordSchema.parse(data);
}

export async function shortUrlKeyStatus(admin = createAdminClient()) {
  const record = await readRecord(admin);
  return { configured: Boolean(record), updatedAt: record?.updatedAt ?? null };
}

// Server-side issuing integrations only. Never return this value in a response.
export async function loadShortUrlApiKey(admin = createAdminClient()) {
  const record = await readRecord(admin);
  return record ? decryptShortUrlKey(record.encryptedKey) : null;
}

export async function saveShortUrlApiKey(input: unknown, admin = createAdminClient()) {
  const { apiKey } = shortUrlKeySchema.parse(input);
  const record = { encryptedKey: encryptShortUrlKey(apiKey), updatedAt: new Date().toISOString() };
  await writeAdminSetting(PATH, record, admin);
  return { configured: true, updatedAt: record.updatedAt };
}
