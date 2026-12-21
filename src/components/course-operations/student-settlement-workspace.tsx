"use client";
import { useState, useTransition, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { PaidRosterActionsContext } from "@/components/jobs/paid-roster-actions-context";
import { CourseCostManager } from "@/components/course-costs/course-cost-manager";
import { CourseOrdersManager } from "@/components/course-operations/course-orders-manager";
import { CourseSettlementManager } from "@/components/course-settlements/course-settlement-manager";
import { PreliminarySettlement } from "@/components/course-settlements/preliminary-settlement";
import { CourseRosterShareDialog } from "./course-roster-share-dialog";
import { PaidStudentComparisonDialog } from "./paid-student-comparison-dialog";
import { ExistingStudentDialog } from "./existing-student-dialog";
import { OrderUpdateDialog } from "./order-update-dialog";
import { ErpOrderImportDialog } from "./erp-order-import-dialog";
import type { RosterRow } from "@/lib/jobs/types";
import { StudentSettlementReset } from "./student-settlement-reset";
import type { StudentSettlementResetTarget } from "@/lib/course-operations/student-settlement-reset";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import { ToastNotice } from "@/components/ui/toast";

export type StudentSettlementTab =
  | "orders"
  | "paid-students"
  | "costs"
  | "preliminary"
  | "settlement";

export function StudentSettlementWorkspace({
  courseId,
  initialCourseName,
  instructorName,
  initialTab,
  paidRoster,
}: {
  courseId: string;
  initialCourseName: string;
  instructorName: string;
  initialTab: StudentSettlementTab;
  paidRoster: ReactNode;
}) {
  const params = useSearchParams();
  const requestedTab = params.get("tab");
  const activeTab = requestedTab === "orders" || requestedTab === "paid-students" || requestedTab === "costs"
    || requestedTab === "preliminary" || requestedTab === "settlement" ? requestedTab : initialTab;
  function setActiveTab(tab: StudentSettlementTab) {
    const url = new URL(window.location.href);
    url.searchParams.set("tab", tab);
    window.history.replaceState(null, "", url);
  }
  const [paidActions, setPaidActions] = useState<HTMLDivElement | null>(null);
  const [courseName, setCourseName] = useState(initialCourseName);
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const [ordersRevision, setOrdersRevision] = useState(0);
  const [invite, setInvite] = useState<{ jobId: string; addedRows: RosterRow[] } | null>(null);
  const [resetNotice, setResetNotice] = useState("");

  function handleReset(target: StudentSettlementResetTarget, count: number) {
    setInvite(null);
    if (target === "orders") setOrdersRevision((current) => current + 1);
    setResetNotice(target === "orders"
      ? `주문내역 ${count.toLocaleString("ko-KR")}건을 리셋했습니다.`
      : `유료수강생 ${count.toLocaleString("ko-KR")}명의 현재 명단을 리셋했습니다. 이전 명단·발송 이력은 유지됩니다.`);
    startRefresh(() => router.refresh());
  }

  return (
    <Tabs
      value={activeTab}
      onValueChange={(value) => setActiveTab(value as StudentSettlementTab)}
      className="gap-6"
    >
      <div className="flex min-w-0 items-center gap-3 overflow-x-auto py-1">
        <TabsList className="shrink-0">
          <TabsTrigger value="orders" className="h-10">
            주문내역
          </TabsTrigger>
          <TabsTrigger value="paid-students" className="h-10">
            유료수강생
          </TabsTrigger>
          <TabsTrigger value="costs" className="h-10">
            비용
          </TabsTrigger>
          <TabsTrigger value="preliminary" className="h-10">예비정산</TabsTrigger>
          <TabsTrigger value="settlement" className="h-10">
            정산
          </TabsTrigger>
        </TabsList>
        <div ref={setPaidActions} className="ml-auto flex shrink-0 items-center gap-2">
          {activeTab === "orders" && <OrderUpdateDialog courseId={courseId} onUpdated={result => {
            setCourseName(result.courseName);
            setInvite(result.paidRosterSync?.invite ?? null);
            setOrdersRevision(current => current + 1);
            startRefresh(() => router.refresh());
          }} />}
          {activeTab === "orders" && <ErpOrderImportDialog key={courseId} courseId={courseId} instructorName={instructorName} onUpdated={result => {
            if (result.courseName) setCourseName(result.courseName);
            setInvite(result.paidRosterSync?.invite ?? null);
            setOrdersRevision(current => current + 1);
            startRefresh(() => router.refresh());
          }} />}
          {activeTab === "orders" || activeTab === "paid-students" ? (
            <StudentSettlementReset key={activeTab} courseId={courseId} courseName={courseName}
              target={activeTab} disabled={refreshing} onReset={handleReset} />
          ) : null}
          {activeTab === "paid-students" && <>
            <ExistingStudentDialog courseId={courseId} />
            <CourseRosterShareDialog courseId={courseId} />
            <PaidStudentComparisonDialog key={courseId} courseId={courseId} />
          </>}
        </div>
      </div>

      <ToastNotice message={resetNotice} onDismiss={() => setResetNotice("")} />

      <TabsContent value="orders" className="mt-0">
        <CourseOrdersManager
          key={ordersRevision}
          courseId={courseId}
          courseName={courseName}
          initialInvite={invite}
          onRosterSaved={() => setActiveTab("paid-students")}
        />
      </TabsContent>
      <TabsContent value="paid-students" className="mt-0">
        {refreshing ? <p role="status" className="py-12 text-center text-sm text-muted-foreground">유료수강생 명단을 새로고침하는 중입니다.</p> : (
          <PaidRosterActionsContext.Provider value={activeTab === "paid-students" ? paidActions : null}>
            {paidRoster}
          </PaidRosterActionsContext.Provider>
        )}
      </TabsContent>
      <TabsContent value="costs" className="mt-0">
        <CourseCostManager courseId={courseId} instructorName={instructorName} />
      </TabsContent>
      <TabsContent value="preliminary" className="mt-0">
        <PreliminarySettlement key={courseId} courseId={courseId} />
      </TabsContent>
      <TabsContent value="settlement" className="mt-0">
        <CourseSettlementManager
          courseId={courseId}
          courseName={courseName}
          instructorName={instructorName}
        />
      </TabsContent>
    </Tabs>
  );
}
