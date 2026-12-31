import "server-only";
export const callbackPath = "/api/kakao/callback";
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
