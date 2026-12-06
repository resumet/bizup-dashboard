import { CHAT_SHORT_LINKS, SHORT_LINK_TYPES } from "@/lib/short-links/types";
import type { CourseOperationsDraft } from "./types";

export type CourseLinkTableFieldKey = Extract<keyof CourseOperationsDraft, `${string}Link`>;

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

const issuableLinks = { ...SHORT_LINK_TYPES, ...CHAT_SHORT_LINKS };

function issuableRow(shortField: keyof typeof issuableLinks, required = false): CourseLinkTableRow {
  const { sourceField, sourceLabel, label } = issuableLinks[shortField];
  return {
    base: { field: sourceField, label: sourceLabel, required },
    short: { field: shortField, label, required },
  };
}

type CourseLinkTableGroup = { title: string; rows: readonly CourseLinkTableRow[] };

export const COURSE_LINK_TABLE_GROUPS: readonly CourseLinkTableGroup[] = [
  {
    title: "강의 페이지",
    rows: [
      issuableRow("landingPageQrLink", true),
      {
        base: { field: "googleLandingPageLink", label: "구글 전용 랜딩" },
        short: { field: "googleLandingPageQrLink", label: "구글 전용 랜딩 QR" },
      },
      issuableRow("paymentLink", true),
    ],
  },
  {
    title: "소통링크",
    rows: [
      issuableRow("freeKakaoRoom1ShortLink", true),
      { base: { field: "courseViewingLink", label: "유튜브 라이브 링크" } },
      {
        base: { field: "freeGiftLink", label: "사후 세일즈 링크" },
        short: { field: "freeGiftShortLink", label: "사후 세일즈 짧은 주소" },
      },
      {
        base: { field: "paymentGuideLink", label: "결제 안내 링크" },
        short: { field: "paymentGuideShortLink", label: "결제 안내 짧은 주소" },
      },
      issuableRow("freeKakaoRoom2ShortLink"),
      { base: { field: "communicationRoomLink", label: "소통방" } },
    ],
  },
];

export const OTHER_LINKS_GROUP: CourseLinkTableGroup = {
  title: "기타링크",
  rows: [
    { base: { field: "inquiryLink", label: "플친문의링크", required: true } },
    { base: { field: "courseMaterialsLink", label: "강사자료 드라이브" } },
    { base: { field: "freeGiftFolderLink", label: "무료선물 폴더" } },
    { base: { field: "courseCanvaLink", label: "교안 (캔바)" } },
    { base: { field: "preQuestionFormLink", label: "사전질문지 폼주소" } },
    { base: { field: "preQuestionResponsesLink", label: "사전질문지 응답지 주소" } },
  ],
};
