import { ISSUABLE_COURSE_LINKS, type IssuableCourseLinkField } from "@/lib/short-links/types";
import type { CourseOperationsDraft } from "./types";

export type CourseLinkTableFieldKey = Extract<keyof CourseOperationsDraft, `${string}Link` | "preBlogLink1" | "preBlogLink2">;

export type CourseLinkTableField = {
  field: CourseLinkTableFieldKey;
  label: string;
  required?: boolean;
};

export type CourseLinkTableBase = CourseLinkTableField | {
  field: "paymentGuideLink";
  label: string;
  required?: false;
};

export type CourseLinkTableRow = {
  base: CourseLinkTableBase;
  short?: CourseLinkTableField;
};

function issuableRow(shortField: Exclude<IssuableCourseLinkField, "replayGuideShortLink">, required = false): CourseLinkTableRow {
  const { sourceField, sourceLabel, label } = ISSUABLE_COURSE_LINKS[shortField];
  return {
    base: sourceField === "paymentGuideLink"
      ? { field: sourceField, label: sourceLabel }
      : { field: sourceField, label: sourceLabel, required },
    short: { field: shortField, label, required },
  };
}

type CourseLinkTableGroup = { title: string; rows: readonly CourseLinkTableRow[] };

export const AD_LANDING_ROWS: readonly CourseLinkTableRow[] = [
  issuableRow("googleAdShortLink"),
  issuableRow("kakaoAdShortLink"),
  issuableRow("naverAdShortLink"),
];

export const COURSE_LINK_TABLE_ROWS: readonly CourseLinkTableRow[] = [
  issuableRow("landingPageQrLink", true),
  issuableRow("paymentLink", true),
  issuableRow("freeGiftShortLink"),
  issuableRow("paymentGuideShortLink"),
];

export const MORE_LINK_TABLE_ROWS: readonly CourseLinkTableRow[] = [
  issuableRow("freeKakaoRoom2ShortLink"),
  issuableRow("googleLandingPageQrLink"),
  issuableRow("communicationRoomShortLink"),
];

export const OTHER_LINKS_GROUP: CourseLinkTableGroup = {
  title: "기타링크",
  rows: [
    { base: { field: "preBlogLink1", label: "사전 블로그 링크 1" } },
    { base: { field: "preBlogLink2", label: "사전 블로그 링크 2" } },
    { base: { field: "inquiryLink", label: "플친문의링크", required: true } },
    { base: { field: "courseMaterialsLink", label: "강사자료 드라이브" } },
    { base: { field: "freeGiftFolderLink", label: "무료선물 폴더" } },
    { base: { field: "courseCanvaLink", label: "교안 (캔바)" } },
    { base: { field: "preQuestionFormLink", label: "사전질문지 폼주소" } },
    { base: { field: "preQuestionResponsesLink", label: "사전질문지 응답지 주소" } },
  ],
};

export const requiredLinkFields = [...COURSE_LINK_TABLE_ROWS, ...MORE_LINK_TABLE_ROWS, ...OTHER_LINKS_GROUP.rows]
  .flatMap(({ base, short }) => short ? [base, short] : [base])
  .filter((field): field is CourseLinkTableField => field.required === true);
