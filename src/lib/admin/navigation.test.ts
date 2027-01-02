import assert from "node:assert/strict";
import test from "node:test";

import { ADMIN_ACCOUNT_MENU_ITEMS } from "./navigation";

test("관리자 계정 상세 메뉴는 기존 관리자 기능 전체를 제공한다", () => {
  assert.deepEqual(ADMIN_ACCOUNT_MENU_ITEMS, [
    { label: "관리자 설정", href: "/admin" },
    { label: "회사자료", href: "https://drive.google.com/drive/folders/1g9i2dpRiuPy6rmgMamh59IvQl3g0c449?usp=drive_link", external: true },
    { label: "입출금 장부", href: "/services/cash-ledger" },
    { label: "일별 자금 흐름", href: "/admin/cash-flow" },
    { label: "월별 통합정산", href: "/services/course-operations/students-settlements/monthly" },
    { label: "임직원 관리", href: "/hr/personnel" },
    { label: "비품 관리", href: "/admin/supplies" },
    { label: "캘린더 항목 관리", href: "/admin/calendar" },
    { label: "국내매체 랜딩페이지 설정", href: "/admin/landing-settings" },
    { label: "이메일 육성 설정", href: "/admin/email-nurturing" },
    { label: "랜딩 정책 관리", href: "/admin/landing-policies" },
    { label: "실험실", href: "/admin/labs" },
  ]);
});
