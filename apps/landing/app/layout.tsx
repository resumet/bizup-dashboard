import type { ReactNode } from "react";
import { ToastProvider } from "@/components/ui/toast";
import { dashboardOrigin } from "../backend";
import { landingTags } from "@/lib/course-ad-landings/gtm";
import "./styles.css";

export const dynamic = "force-dynamic";

async function siteTags() {
  try {
    const response = await fetch(dashboardOrigin + "/api/public/landing-settings", {
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) throw Error("settings");
    return landingTags((await response.json()).containerId);
  } catch {
    console.warn("공통 GTM 설정을 불러오지 못했습니다.");
    return null;
  }
}

export const metadata = { title: "비즈업클래스" };
export default async function Layout({ children }: { children: ReactNode }) {
  const tags = await siteTags();
  return <html lang="ko">
    <head>{tags && <script id="bizup-gtm" dangerouslySetInnerHTML={{ __html: tags.loader }} />}</head>
    <body>
      {tags && <noscript dangerouslySetInnerHTML={{ __html: tags.fallback }} />}
      <ToastProvider>{children}</ToastProvider>
    </body>
  </html>;
}
