import Link from "next/link";
import { redirect } from "next/navigation";
import { FilePlus2, FileText } from "lucide-react";

import { BusinessTripPaymentStatus } from "@/components/business-trip-reports/payment-status-badge";
import { tripReportTitle } from "@/lib/business-trip-reports/document";
import { savedTripByline } from "@/lib/business-trip-reports/model";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  BusinessTripReportError,
  loadBusinessTripReports,
  requireBusinessTripReportContext,
} from "@/lib/business-trip-reports/server";

export default async function BusinessTripReportsPage() {
  const context = await requireBusinessTripReportContext().catch((error: unknown) => {
    if (error instanceof BusinessTripReportError && error.status === 401) redirect("/login");
    throw error;
  });
  const reports = await loadBusinessTripReports(context);

  return (
    <main className="min-h-screen">
      <div className="mx-auto w-full max-w-[1600px] space-y-6 p-5 sm:p-7 lg:p-9">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">출장보고서</h1>
          <Button asChild>
            <Link href="/services/business-trip-reports/new">
              <FilePlus2 aria-hidden="true" />
              출장보고서 작성
            </Link>
          </Button>
        </div>

        <Card className="overflow-hidden py-0">
          <CardContent className="px-0">
            {reports.length ? (
              <div className="overflow-x-auto">
                <Table className="min-w-[540px]">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-5">제목</TableHead>
                      <TableHead className="w-36">첨부파일</TableHead>
                      <TableHead className="w-44 pr-5">지급 상태</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {reports.map((report) => (
                      <TableRow key={report.id}>
                        <TableCell className="pl-5 font-medium">
                          <Link href={`/services/business-trip-reports/${report.id}`} className="group inline-block">
                            <span className="group-hover:text-primary group-hover:underline">{tripReportTitle}</span>
                            <span className="mt-1 block text-xs font-normal text-muted-foreground">{savedTripByline(report)}</span>
                          </Link>
                        </TableCell>
                        <TableCell className="max-w-40 truncate text-muted-foreground">{report.fileName ?? "-"}</TableCell>
                        <TableCell className="pr-5"><BusinessTripPaymentStatus report={report} canComplete={context.isSuperAdmin} /></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <div className="flex min-h-72 flex-col items-center justify-center gap-3 px-6 text-center text-muted-foreground">
                <FileText className="size-10" aria-hidden="true" />
                <p>작성된 출장보고서가 없습니다.</p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
