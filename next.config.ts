import type { NextConfig } from "next";
import { withWorkflow } from "workflow/next";
import { HTML_LIMITED_BOT_UA_RE } from "next/dist/shared/lib/router/utils/html-bots";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@react-email/render"],
  // Preserve Next's default crawlers and send Kakao previews metadata in <head>.
  htmlLimitedBots: new RegExp(`${HTML_LIMITED_BOT_UA_RE.source}|KakaoTalk|KakaoStory|KakaoBot`, "i"),
  async headers() {
    return [
      { source: "/editor/", headers: [{ key: "Cache-Control", value: "no-cache" }, { key: "X-Robots-Tag", value: "noindex, nofollow" }] },
      { source: "/editor/index.html", headers: [{ key: "Cache-Control", value: "no-cache" }, { key: "X-Robots-Tag", value: "noindex, nofollow" }] },
      { source: "/editor/assets/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      { source: "/editor/assets/gifts/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=86400" }] },
      { source: "/editor/models/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=604800" }] },
      ...["/auth/callback", "/auth/confirm", "/auth/invite-error", "/set-password", "/c/:code"].map((source) => ({
      source,
      headers: [
        { key: "Cache-Control", value: "private, no-store, max-age=0" },
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "X-Robots-Tag", value: "noindex, nofollow" },
      ],
      })),
    ];
  },
  outputFileTracingIncludes: {
    "/api/course-operations/*/orders/erp": [
      "./node_modules/playwright-core/browsers.json",
      "./node_modules/@sparticuz/chromium/bin/*.br",
      "./node_modules/@sparticuz/chromium/build/*.js",
      "./node_modules/@sparticuz/chromium/package.json",
      "./node_modules/modern-tar/dist/**/*.js",
      "./node_modules/modern-tar/package.json",
    ],
    "/.well-known/workflow/v1/step": ["./pdf-worker/convert.py", "./pdf-worker/requirements.txt"],
    "/api/tools/youtube-download": ["./youtube-worker/app.py", "./youtube-worker/requirements-sandbox.txt"],
    "/api/tools/youtube-download/info": ["./youtube-worker/app.py", "./youtube-worker/requirements-sandbox.txt"],
  },
  // 사내 네트워크 주소로 로컬 개발 화면을 확인할 때 클라이언트 번들을 허용합니다.
  allowedDevOrigins: ["192.168.105.54"],
};

export default withWorkflow(nextConfig);
