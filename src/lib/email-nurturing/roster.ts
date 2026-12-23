import "server-only";
import { isDeepStrictEqual } from "node:util";
import { isAccountDisabled } from "@/lib/admin/account-status";
import { hasAdminAccess } from "@/lib/admin/access";
import { loadAdLandingApplicants } from "@/lib/ad-performance/landing-applicants";
import { mergeLandingApplicants } from "@/lib/free-students/model";
import { loadFreeStudents } from "@/lib/free-students/server";
import { saveFetchedApplicants } from "@/lib/free-students/sync";
import { createAdminClient } from "@/lib/supabase/admin";
import { live } from "./ses";

type Claim = { course_id: string; sync_by: string; sync_started: string };
export async function claimRosters(): Promise<Claim[]> {
  if (!live()) return [];
  const { data, error } = await createAdminClient().rpc("email_sync_claim");
  if (error) throw new Error("신청자 동기화 대상을 확인하지 못했습니다.");
  return data;
}

export async function refreshRoster(claim: Claim) {
  if (!live()) return;
  const admin = createAdminClient();
  const id = claim.course_id;
  const current = () =>
    admin
      .from("email_settings")
      .select("course_id")
      .eq("course_id", id)
      .eq("sync_by", claim.sync_by)
      .eq("sync_started", claim.sync_started)
      .eq("paused", false)
      .maybeSingle();
  let issue = "신청자 자동 갱신 권한을 확인하세요.";
  try {
    const [account, lookup] = await Promise.all([
      admin.auth.admin.getUserById(claim.sync_by),
      admin
        .from("courses")
        .select(
          "id,workspace_id,free_webinar_at,landing_page_link,google_landing_page_link",
        )
        .eq("id", id)
        .single(),
    ]);
    const user = account.data.user,
      course = lookup.data;
    if (!user || isAccountDisabled(user) || !course) throw new Error();
    const member = await admin
      .from("workspace_members")
      .select("role")
      .eq("workspace_id", course.workspace_id)
      .eq("user_id", user.id)
      .maybeSingle();
    if (!member.data || !hasAdminAccess(user.email, member.data.role))
      throw new Error();
    if (
      !course.free_webinar_at ||
      Date.parse(course.free_webinar_at) <= Date.now()
    )
      return;
    issue =
      "무료 명단 갱신에 실패했습니다. 랜딩 링크와 시스템노바 연결을 확인하세요.";
    const before = await loadFreeStudents(admin, id);
    const { base, googleRows } = await loadAdLandingApplicants(
      course.landing_page_link?.trim() || "",
      course.google_landing_page_link?.trim() || "",
    );
    const rows = mergeLandingApplicants(base?.rows ?? [], googleRows);
    if (!rows.length && before?.rows.length) {
      issue =
        "조회된 신청자가 없어 기존 명단을 유지했습니다. 원본을 확인하세요.";
      throw new Error();
    }
    const active = await current();
    if (active.error) throw active.error;
    if (!active.data) return;
    if (!isDeepStrictEqual(rows, before?.rows)) {
      issue =
        "명단이나 링크가 변경되었습니다. 다음 자동 갱신에서 재시도합니다.";
      await saveFetchedApplicants(
        { admin, user, course },
        rows,
        before?.updated_at ?? null,
      );
    }
    issue = "";
  } catch {
    // Avoid persisting raw upstream responses or credentials.
  }
  const { error } = await admin
    .from("email_settings")
    .update(
      issue
        ? { sync_error: issue }
        : { sync_error: null, synced_at: new Date().toISOString() },
    )
    .eq("course_id", id)
    .eq("sync_started", claim.sync_started)
    .eq("sync_by", claim.sync_by);
  if (error) throw new Error("신청자 자동 갱신 결과를 저장하지 못했습니다.");
}
