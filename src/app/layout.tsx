import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Script from "next/script";
import { AppShell } from "@/components/layout/app-shell";
import { FinanceMenuProvider } from "@/components/auth/user-account-menu";
import { configuredCourseOperationsWorkspaceId } from "@/lib/course-operations/server";
import { hasAdminAccess } from "@/lib/admin/access";
import { getCurrentUserClaims } from "@/lib/supabase/current-user";
import { inviteRedirectScript } from "@/lib/supabase/invite-redirect-script";
import { createClient } from "@/lib/supabase/server";
import "./globals.css";
import { ToastProvider } from "@/components/ui/toast";
import { SpeedInsights } from "@vercel/speed-insights/next";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "BizUp | 서비스 대시보드",
  description: "비즈업 운영자를 위한 서비스 대시보드",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Display-only identity: verified locally from the session JWT so the app
  // shell can stream without waiting on Supabase Auth. Pages and the services
  // layout still enforce access with getCurrentUser().
  const user = await getCurrentUserClaims();
  const email = user?.email ?? null;
  const userName = user?.displayName ?? "사용자";

  const { data: superAdminMembership } = user
    ? await (await createClient())
        .from("workspace_members")
        .select("role,workspace_id,workspaces(is_primary)")
        .eq("user_id", user.id)
        .in("role", ["super_admin", "admin"])
    : { data: null };
  const isSuperAdmin = Boolean(superAdminMembership?.some(m => m.role === "super_admin"));
  const workspace = configuredCourseOperationsWorkspaceId();
  const financeRole = superAdminMembership?.find(m => {
    const target = Array.isArray(m.workspaces) ? m.workspaces[0] : m.workspaces;
    return workspace ? m.workspace_id === workspace : target?.is_primary;
  })?.role;

  return (
    <html
      lang="ko"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-background text-foreground">
        <Script id="supabase-invite-redirect" strategy="beforeInteractive">{inviteRedirectScript}</Script>
        <ToastProvider>
          <FinanceMenuProvider allowed={hasAdminAccess(email, financeRole)}>
            <AppShell email={email} userName={userName} isSuperAdmin={isSuperAdmin}>
              {children}
            </AppShell>
          </FinanceMenuProvider>
        </ToastProvider>
        <SpeedInsights />
      </body>
    </html>
  );
}
