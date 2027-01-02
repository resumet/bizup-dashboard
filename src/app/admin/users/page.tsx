import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Search,
  ShieldCheck,
  UserRoundCheck,
  UsersRound,
} from "lucide-react";

import { UserRoleSelect } from "@/components/admin/user-role-select";
import { UserNameEditor } from "@/components/admin/user-name-editor";
import { UserStatusToggle } from "@/components/admin/user-status-toggle";
import { UserPasswordEditor } from "@/components/admin/user-password-editor";
import { CommonLinksManager } from "@/components/admin/common-links-manager";
import { ShortUrlKeyManager } from "@/components/admin/short-url-key-manager";
import { RequiredPhoneSalesContacts } from "@/components/admin/required-phone-sales-contacts";
import { CalendarMeetingTypesManager } from "@/components/admin/calendar-meeting-types-manager";
import { MenuSearchKeywordsManager } from "@/components/admin/menu-search-keywords-manager";
import { YoutubeFilmingAlertSettingsManager } from "@/components/admin/youtube-filming-alert-settings-manager";
import { DashboardAlertCompletions } from "@/components/admin/dashboard-alert-completions";
import { loadDashboardMenuSearchKeywordSettings } from "@/lib/admin/menu-search-keywords-storage";
import { calendarContext, loadMeetingTypes } from "@/lib/shared-calendar/server";
import { UserAccountMenu } from "@/components/auth/user-account-menu";
import { BrandHomeLink } from "@/components/layout/brand-home-link";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  isSuperAdminEmail,
  SUPER_ADMIN_EMAIL,
} from "@/lib/admin/access";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadAdminUsers } from "@/lib/admin/users";
import { getAuthenticatedUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_YOUTUBE_FILMING_ALERT_WEEKS } from "@/lib/youtube-management/settings";
import { loadYoutubeFilmingAlertSettings } from "@/lib/youtube-management/settings-server";

type AdminUsersPageProps = {
  searchParams: Promise<{ q?: string | string[] }>;
};

const dateFormatter = new Intl.DateTimeFormat("ko-KR", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Seoul",
});

function formatDate(value: string | null) {
  return value ? dateFormatter.format(new Date(value)) : "기록 없음";
}

function roleLabel(role: string) {
  if (role === "super_admin") return "최고관리자";
  if (role === "admin") return "관리자";
  if (role === "user" || role === "operator" || role === "viewer") return "사용자";
  return role;
}

function accountRoleLabel(role: "super_admin" | "admin" | "user") {
  if (role === "super_admin") return "최고관리자";
  if (role === "admin") return "관리자";
  return "사용자";
}

export default async function AdminUsersPage({
  searchParams,
}: AdminUsersPageProps) {
  const supabase = await createClient();
  const currentUser = await getAuthenticatedUser(supabase);

  if (!currentUser) redirect("/login");
  const admin = createAdminClient();
  const { data: currentMembership } = await admin
    .from("workspace_members")
    .select("role")
    .eq("user_id", currentUser.id)
    .eq("role", "super_admin")
    .limit(1)
    .maybeSingle();
  if (!isSuperAdminEmail(currentUser.email) && !currentMembership) notFound();

  const adminSettings = await calendarContext(true).then(async (context) => {
    const [calendarResult, menuSearchResult, youtubeFilmingAlertResult] = await Promise.allSettled([
      loadMeetingTypes(context.supabase, context.workspaceId),
      loadDashboardMenuSearchKeywordSettings(context.workspaceId),
      loadYoutubeFilmingAlertSettings(context.workspaceId),
    ]);
    return {
      calendarTypes: calendarResult.status === "fulfilled" ? calendarResult.value : [],
      calendarError: calendarResult.status === "rejected" ? "회의 항목을 불러오지 못했습니다. 새로고침해 주세요." : "",
      menuSearchSettings: menuSearchResult.status === "fulfilled" ? menuSearchResult.value : { keywords: {} },
      menuSearchError: menuSearchResult.status === "rejected" ? "메뉴 검색어를 불러오지 못했습니다. 새로고침해 주세요." : "",
      youtubeFilmingAlertSettings: youtubeFilmingAlertResult.status === "fulfilled" ? youtubeFilmingAlertResult.value : { filmingAlertWeeks: DEFAULT_YOUTUBE_FILMING_ALERT_WEEKS },
      youtubeFilmingAlertError: youtubeFilmingAlertResult.status === "rejected" ? "유튜브 촬영 일정 알림 설정을 불러오지 못했습니다. 새로고침해 주세요." : "",
    };
  }).catch(() => ({
    calendarTypes: [],
    calendarError: "회의 항목을 불러오지 못했습니다. 새로고침해 주세요.",
    menuSearchSettings: { keywords: {} },
    menuSearchError: "메뉴 검색어를 불러오지 못했습니다. 새로고침해 주세요.",
    youtubeFilmingAlertSettings: { filmingAlertWeeks: DEFAULT_YOUTUBE_FILMING_ALERT_WEEKS },
    youtubeFilmingAlertError: "유튜브 촬영 일정 알림 설정을 불러오지 못했습니다. 새로고침해 주세요.",
  }));

  const params = await searchParams;
  const queryValue = Array.isArray(params.q) ? params.q[0] : params.q;
  const query = queryValue?.trim() ?? "";
  const normalizedQuery = query.toLowerCase();
  const result = await loadAdminUsers().then(
    (users) => ({ users, error: null }),
    (error: unknown) => ({
      users: [],
      error:
        error instanceof Error
          ? error.message
          : "계정 정보를 불러오지 못했습니다.",
    }),
  );
  const completedAlerts = await createClient().then(async () => {
    const context = await calendarContext(true);
    const { data } = await context.supabase.from("dashboard_preparation_alert_completions").select("id,title,description,due_date,completed_at").eq("workspace_id", context.workspaceId).order("completed_at", { ascending: false }).limit(10);
    return (data ?? []).map((item) => ({ id: item.id, title: item.title, description: item.description, dueDate: item.due_date, completedAt: item.completed_at }));
  }).catch(() => []);

  const sortedUsers = result.users.toSorted((left, right) => {
    const leftIsSuperAdmin = left.accessRole === "super_admin";
    const rightIsSuperAdmin = right.accessRole === "super_admin";
    if (leftIsSuperAdmin !== rightIsSuperAdmin) {
      return leftIsSuperAdmin ? -1 : 1;
    }
    return right.createdAt.localeCompare(left.createdAt);
  });
  const filteredUsers = normalizedQuery
    ? sortedUsers.filter((user) =>
        [
          user.email,
          user.displayName,
          user.id,
          ...user.providers,
          accountRoleLabel(user.accessRole),
          ...user.workspaces.flatMap((workspace) => [
            workspace.name,
            roleLabel(workspace.role),
          ]),
        ].some((value) => value.toLowerCase().includes(normalizedQuery)),
      )
    : sortedUsers;
  const adminCount = sortedUsers.filter(
    (user) => user.accessRole === "admin",
  ).length;
  const superAdminCount = sortedUsers.filter(
    (user) => user.accessRole === "super_admin",
  ).length;
  const userCount = sortedUsers.filter(
    (user) => user.accessRole === "user",
  ).length;

  return (
    <main className="min-h-screen bg-muted/30">
      <header className="border-b bg-background">
        <div className="mx-auto flex h-18 max-w-[1900px] items-center justify-between gap-4 px-5 lg:px-8">
          <div className="flex items-center gap-3">
            <BrandHomeLink showName={false} />
            <div>
              <p className="font-semibold">관리자 화면</p>
              <p className="text-xs text-muted-foreground">최고관리자 전용</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <UserAccountMenu email={currentUser.email ?? SUPER_ADMIN_EMAIL} name={currentUser.displayName ?? "사용자"} isSuperAdmin={Boolean(currentMembership)} />
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-[1900px] space-y-6 px-5 py-8 lg:px-8">
        <section><div className="mb-3 flex items-center justify-between"><h2 className="text-xl font-semibold">완료된 사전 준비 알림</h2><Button asChild variant="outline" size="sm"><Link href="/admin/dashboard-alerts">더보기</Link></Button></div><Card><CardContent className="p-5"><DashboardAlertCompletions initialItems={completedAlerts} /></CardContent></Card></section>
        <Button asChild variant="outline"><Link href="/admin/landing-settings">국내매체 랜딩페이지 설정</Link></Button>
        <Button asChild variant="outline"><Link href="/admin/email-nurturing">이메일 육성 설정</Link></Button>
        <CommonLinksManager />
        <ShortUrlKeyManager />
        <RequiredPhoneSalesContacts />
        <MenuSearchKeywordsManager initialSettings={adminSettings.menuSearchSettings} loadError={adminSettings.menuSearchError} />
        <YoutubeFilmingAlertSettingsManager initialSettings={adminSettings.youtubeFilmingAlertSettings} loadError={adminSettings.youtubeFilmingAlertError} />
        <CalendarMeetingTypesManager initialTypes={adminSettings.calendarTypes} loadError={adminSettings.calendarError} />
        <section>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            사용자 계정과 정보 설정하기
          </h1>
        </section>

        {result.error ? (
          <Alert variant="destructive">
            <AlertCircle />
            <AlertTitle>계정 정보를 불러오지 못했습니다</AlertTitle>
            <AlertDescription>{result.error}</AlertDescription>
          </Alert>
        ) : (
          <>
            <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="계정 요약">
              {[
                { label: "전체 계정", value: sortedUsers.length, icon: UsersRound },
                { label: "최고관리자", value: superAdminCount, icon: ShieldCheck },
                { label: "관리자", value: adminCount, icon: UserRoundCheck },
                { label: "사용자", value: userCount, icon: CheckCircle2 },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <Card key={item.label}>
                    <CardContent className="flex items-center justify-between p-5">
                      <div>
                        <p className="text-sm text-muted-foreground">{item.label}</p>
                        <p className="mt-1 text-2xl font-semibold">{item.value.toLocaleString("ko-KR")}명</p>
                      </div>
                      <span className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
                        <Icon className="size-5" />
                      </span>
                    </CardContent>
                  </Card>
                );
              })}
            </section>

            <Card>
              <CardHeader className="gap-4 border-b sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <CardTitle>계정 목록</CardTitle>
                  <p className="mt-1 text-sm text-muted-foreground">
                    최고관리자 계정: {SUPER_ADMIN_EMAIL}
                  </p>
                </div>
                <form method="get" className="flex w-full gap-2 sm:w-auto">
                  <div className="relative min-w-0 flex-1 sm:w-80">
                    <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      name="q"
                      defaultValue={query}
                      className="pl-9"
                      placeholder="이름, 이메일, 역할, 워크스페이스 검색"
                      aria-label="사용자 계정 검색"
                    />
                  </div>
                  <Button type="submit" variant="outline">검색</Button>
                  {query ? (
                    <Button asChild variant="ghost">
                      <Link href="/admin">초기화</Link>
                    </Button>
                  ) : null}
                </form>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="px-5">이름</TableHead>
                      <TableHead>계정</TableHead>
                      <TableHead>권한</TableHead>
                      <TableHead>계정 상태</TableHead>
                      <TableHead>비밀번호</TableHead>
                      <TableHead>인증</TableHead>
                      <TableHead>워크스페이스</TableHead>
                      <TableHead>가입일</TableHead>
                      <TableHead className="pr-5">최근 로그인</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredUsers.length ? (
                      filteredUsers.map((user) => {
                        const isBootstrapSuperAdmin = isSuperAdminEmail(user.email);
                        const isSuperAdmin = user.accessRole === "super_admin";
                        return (
                          <TableRow key={user.id}>
                            <TableCell className="px-5 py-4">
                              <UserNameEditor userId={user.id} initialName={user.displayName} />
                            </TableCell>
                            <TableCell className="py-4">
                              <div className="flex items-center gap-2">
                                <span className="font-medium">{user.email}</span>
                                <Badge variant={isSuperAdmin ? "default" : "secondary"}>
                                  {isSuperAdmin ? "최고관리자" : "일반 계정"}
                                </Badge>
                              </div>
                              <p className="mt-1 font-mono text-xs text-muted-foreground">
                                {user.id}
                              </p>
                              {user.providers.length ? (
                                <p className="mt-1 text-xs text-muted-foreground">
                                  로그인 방식: {user.providers.join(", ")}
                                </p>
                              ) : null}
                            </TableCell>
                            <TableCell>
                              {isBootstrapSuperAdmin ? (
                                <Badge className="gap-1.5">
                                  <ShieldCheck className="size-3.5" />
                                  최고관리자
                                </Badge>
                              ) : (
                                <UserRoleSelect
                                  userId={user.id}
                                  email={user.email}
                                  initialRole={user.accessRole}
                                />
                              )}
                            </TableCell>
                            <TableCell>
                              <UserStatusToggle userId={user.id} email={user.email} initialActive={user.active} disabled={isSuperAdmin || user.id === currentUser.id} />
                            </TableCell>
                            <TableCell>
                              <UserPasswordEditor userId={user.id} email={user.email} disabled={isBootstrapSuperAdmin} />
                            </TableCell>
                            <TableCell>
                              <Badge variant={user.emailConfirmedAt ? "outline" : "destructive"}>
                                {user.emailConfirmedAt ? "인증 완료" : "미인증"}
                              </Badge>
                            </TableCell>
                            <TableCell>
                              {user.workspaces.length ? (
                                <div className="space-y-1.5">
                                  {user.workspaces.map((workspace) => (
                                    <div key={`${workspace.name}-${workspace.joinedAt}`} className="flex items-center gap-2">
                                      <span>{workspace.name}</span>
                                      <Badge variant="outline">{roleLabel(workspace.role)}</Badge>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <span className="text-muted-foreground">연결 없음</span>
                              )}
                            </TableCell>
                            <TableCell>{formatDate(user.createdAt)}</TableCell>
                            <TableCell className="pr-5">
                              {formatDate(user.lastSignInAt)}
                            </TableCell>
                          </TableRow>
                        );
                      })
                    ) : (
                      <TableRow>
                        <TableCell colSpan={8} className="h-32 text-center text-muted-foreground">
                          {query ? "검색 조건에 맞는 계정이 없습니다." : "등록된 계정이 없습니다."}
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </main>
  );
}
