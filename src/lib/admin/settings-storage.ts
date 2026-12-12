import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import type { createAdminClient } from "@/lib/supabase/admin";

const BUCKET = "admin-settings";
type Admin = ReturnType<typeof createAdminClient>;

function encryptionKey(purpose: string) {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) throw new Error("서버 암호화 키가 설정되지 않았습니다.");
  return createHash("sha256").update(`${purpose}:${secret}`).digest();
}

export function encryptAdminSetting(value: string, purpose: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(purpose), iv);
  cipher.setAAD(Buffer.from(purpose));
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map(part => part.toString("base64url")).join(".");
}

export function decryptAdminSetting(value: string, purpose: string) {
  const [iv, tag, encrypted] = value.split(".").map(part => Buffer.from(part, "base64url"));
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(purpose), iv);
  decipher.setAAD(Buffer.from(purpose));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
}

function missing(error: { statusCode?: string | number; message: string }) {
  return String(error.statusCode) === "404" || /^(bucket|object) not found$/i.test(error.message);
}

export async function readAdminSetting(path: string, admin: Admin): Promise<unknown | null> {
  const { data, error } = await admin.storage.from(BUCKET).download(path);
  if (error) {
    if (missing(error)) return null;
    throw new Error("관리자 설정을 불러오지 못했습니다.");
  }
  return JSON.parse(await data.text());
}

export async function writeAdminSetting(path: string, record: object, admin: Admin) {
  const { data: bucket, error: bucketError } = await admin.storage.getBucket(BUCKET);
  if (bucketError && !missing(bucketError)) throw new Error("저장소를 확인하지 못했습니다.");
  if (bucket?.public) throw new Error("비공개 저장소가 필요합니다.");
  if (!bucket) {
    const { error } = await admin.storage.createBucket(BUCKET, { public: false, fileSizeLimit: 262144, allowedMimeTypes: ["application/json"] });
    if (error && String(error.statusCode) !== "409") throw new Error("저장소를 준비하지 못했습니다.");
  }
  const { error } = await admin.storage.from(BUCKET).upload(path, JSON.stringify(record), {
    contentType: "application/json", upsert: true, cacheControl: "0",
  });
  if (error) throw new Error("관리자 설정을 저장하지 못했습니다.");
}
