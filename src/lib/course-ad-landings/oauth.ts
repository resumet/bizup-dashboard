import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { variants } from "./model";
import { landingOrigin } from "./server";

export const callbackPath = "/api/kakao/callback";
export const cookieName = "course_ad_oauth";
const intentSchema = z.object({
  courseId: z.uuid(), variant: z.enum(variants), source: z.enum(["google","naver","kakao","unknown"]),
  medium: z.string(), campaign: z.string(), placement: z.string(), marketing: z.boolean(),
  origin: z.string().optional(), state: z.string(), expires: z.number(),
});
type Intent = z.infer<typeof intentSchema>;
function signature(data: string) {
  return createHmac("sha256", process.env.COURSE_AD_KAKAO_CLIENT_SECRET!).update(data).digest("base64url");
}
export function startIntent(input: Omit<Intent,"state" | "expires">) {
  const state = randomBytes(32).toString("base64url");
  const data = Buffer.from(JSON.stringify({ ...input, state, expires: Date.now() + 600_000 })).toString("base64url");
  const url = new URL("https://kauth.kakao.com/oauth/authorize");
  url.search = new URLSearchParams({ client_id: process.env.COURSE_AD_KAKAO_REST_KEY!, redirect_uri: (input.origin || landingOrigin()) + callbackPath,
    response_type: "code", scope: "name,phone_number", state }).toString();
  return { url, cookie: data + "." + signature(data) };
}
export function readIntent(cookie: string, state: string) {
  const [data, mac] = cookie.split(".");
  if (!data || !mac || !process.env.COURSE_AD_KAKAO_CLIENT_SECRET) return null;
  const expected = Buffer.from(signature(data));
  const actual = Buffer.from(mac);
  if (expected.length !== actual.length || !timingSafeEqual(actual, expected)) return null;
  const parsed = intentSchema.safeParse(JSON.parse(Buffer.from(data, "base64url").toString()));
  return parsed.success && parsed.data.state === state && parsed.data.expires > Date.now() ? parsed.data : null;
}
export async function fetchKakaoAccount(code: string, origin: string, restKey: string, clientSecret?: string) {
  const token = await fetch("https://kauth.kakao.com/oauth/token", { method: "POST", cache: "no-store",
    body: new URLSearchParams({ grant_type: "authorization_code", client_id: restKey,
      ...(clientSecret && { client_secret: clientSecret }), redirect_uri: origin + callbackPath, code }) });
  if (!token.ok) throw new Error("token");
  const { access_token } = await token.json();
  const profile = await fetch("https://kapi.kakao.com/v2/user/me", { cache: "no-store", headers: { Authorization: "Bearer " + access_token } });
  if (!profile.ok) throw new Error("profile");
  const { id, kakao_account: account } = await profile.json();
  return { id, account };
}
export async function kakaoApplicant(code: string, origin = landingOrigin()) {
  const { id, account } = await fetchKakaoAccount(code, origin, process.env.COURSE_AD_KAKAO_REST_KEY!, process.env.COURSE_AD_KAKAO_CLIENT_SECRET);
  if (!Number.isSafeInteger(id) || !account?.name?.trim() || !account?.phone_number?.trim()) return null;
  return { kakao_id: String(id), applicant_name: account.name.trim(), phone: account.phone_number.trim() };
}
