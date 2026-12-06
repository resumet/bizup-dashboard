import { CHAT_SHORT_LINKS, SHORT_LINK_TYPES } from "@/lib/short-links/types";
import type { CourseOperationsDraft } from "./types";

export type CourseLinkTableFieldKey = Extract<keyof CourseOperationsDraft, `${string}Link`>;

export type CourseLinkTableField = {
  field: CourseLinkTableFieldKey;
  label: string;
  required?: boolean;
};

export type CourseLinkTableRow = {
  base: CourseLinkTableField;
  short?: CourseLinkTableField;
};

const issuableLinks = { ...SHORT_LINK_TYPES, ...CHAT_SHORT_LINKS };

function issuableRow(shortField: keyof typeof issuableLinks, required = false): CourseLinkTableRow {
  const { sourceField, sourceLabel, label } = issuableLinks[shortField];
  return {
    base: { field: sourceField, label: sourceLabel, required },
    short: { field: shortField, label, required },
  };
}

export const GOOGLE_LANDING_ROW = {
  base: { field: "googleLandingPageLink", label: "구글 전용 랜딩" },
  short: { field: "googleLandingPageQrLink", label: "구글 전용 랜딩 QR" },
} as const satisfies CourseLinkTableRow;

export const COURSE_LINK_TABLE_GROUPS: ReadonlyArray<{ title: string; rows: readonly CourseLinkTableRow[] }> = [
  {
    title: "강의 페이지",
    rows: [
      issuableRow("landingPageQrLink", true),
      issuableRow("paymentLink", true),
    ],
  },
  {
    title: "소통링크",
    rows: [
      issuableRow("freeKakaoRoom1ShortLink", true),
      issuableRow("freeKakaoRoom2ShortLink"),
      { base: { field: "communicationRoomLink", label: "소통방" } },
      { base: { field: "inquiryLink", label: "문의하기 QR", required: true } },
    ],
  },
  {
    title: "기타링크",
    rows: [
      { base: { field: "courseViewingLink", label: "유튜브 라이브 링크" } },
      { base: { field: "courseMaterialsLink", label: "강사자료 드라이브" } },
      { base: { field: "freeGiftFolderLink", label: "무료선물 폴더" } },
      { base: { field: "courseCanvaLink", label: "교안 (캔바)" } },
      { base: { field: "preQuestionFormLink", label: "사전질문지 폼주소" } },
      { base: { field: "preQuestionResponsesLink", label: "사전질문지 응답지 주소" } },
    ],
  },
];
