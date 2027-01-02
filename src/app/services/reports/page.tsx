import { Banknote, FileChartColumnIncreasing, UsersRound } from "lucide-react";
import { Suspense } from "react";
import { existingRate } from "@/lib/free-students/membership";
import { loadFreeApplicantReport } from "@/lib/reports/free-applicants-server";
import Link from "next/link";
import { BackLink } from "@/components/layout/back-link";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

async function MembershipPreview() {
  const report = await loadFreeApplicantReport().catch(() => undefined);
  if (report === undefined) return <p className="text-sm text-destructive">기가입자 비율을 불러오지 못했습니다.</p>;
  if (!report) return null;
  return <p className="text-sm text-muted-foreground">
    기가입자 비율 <strong className="ml-1 text-lg tabular-nums text-sky-700 dark:text-sky-300">{existingRate(report.total)}</strong>
  </p>;
}

const reports = [
  { title: "결과 보고서", href: "/services/reports/results", icon: FileChartColumnIncreasing, color: "bg-indigo-500/10 text-indigo-700 dark:text-indigo-300" },
  { title: "매출 보고서", href: "/services/reports/sales", icon: Banknote, color: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" },
  { title: "무료강의신청자 분석", href: "/services/reports/free-applicants", icon: UsersRound, color: "bg-sky-500/10 text-sky-700 dark:text-sky-300", preview: MembershipPreview },
];

export default function ReportsPage() {
  return (
    <main className="min-h-screen">
      <header className="border-b bg-background">
        <div className="mx-auto flex h-18 max-w-[1900px] items-center px-5 lg:px-8">
          <Button variant="ghost" size="sm" asChild>
            <BackLink href="/" aria-label="대시보드로 돌아가기" />
          </Button>
          <div className="mx-3 h-5 w-px bg-border" />
          <h1 className="font-semibold">보고서</h1>
        </div>
      </header>
      <div className="mx-auto grid max-w-[1900px] gap-4 px-5 py-10 sm:grid-cols-2 lg:px-8 xl:grid-cols-3">
        {reports.map(({ title, href, icon: Icon, color, preview: Preview }) => (
          <Link
            key={href}
            href={href}
            prefetch={false}
            className="group rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
          >
            <Card className="h-full transition-colors group-hover:border-primary/35 group-hover:bg-muted/20">
              <CardContent className="flex min-h-36 items-center gap-4 p-6">
                <span className={`grid size-12 shrink-0 place-items-center rounded-xl ${color}`}>
                  <Icon className="size-6" aria-hidden="true" />
                </span>
                <div className="space-y-1">
                  <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
                  {Preview && <Suspense fallback={<p className="text-sm text-muted-foreground">집계 중…</p>}><Preview /></Suspense>}
                </div>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </main>
  );
}
