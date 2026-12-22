export const FREE_CHAT_TYPE_KEY = "free_chat";

export const CHAT_SHORT_LINKS = {
  freeKakaoRoom1ShortLink: { label: "무료단톡방1 단축주소", sourceLabel: "무료단톡방1", sourceField: "freeKakaoRoom1Link", column: "free_kakao_room_1_link" },
  freeKakaoRoom2ShortLink: { label: "무료단톡방2 단축주소", sourceLabel: "무료단톡방2", sourceField: "freeKakaoRoom2Link", column: "free_kakao_room_2_link" },
} as const;

export type ChatShortLinkField = keyof typeof CHAT_SHORT_LINKS;
export function isChatShortLinkField(field: string): field is ChatShortLinkField {
  return Object.hasOwn(CHAT_SHORT_LINKS, field);
}

export const AD_SHORT_LINKS = {
  googleAdShortLink: { label: "구글 광고 랜딩페이지 짧은 주소", sourceField: "googleAdLink", sourceLabel: "구글 광고 랜딩페이지", media: "google" },
  kakaoAdShortLink: { label: "카카오 광고 랜딩페이지 짧은 주소", sourceField: "kakaoAdLink", sourceLabel: "카카오 광고 랜딩페이지", media: "kakao" },
  naverAdShortLink: { label: "네이버애즈 랜딩페이지 짧은 주소", sourceField: "naverAdLink", sourceLabel: "네이버애즈 랜딩페이지", media: "naver" },
} as const;

export function isAdShortLinkField(field: string): field is keyof typeof AD_SHORT_LINKS {
  return Object.hasOwn(AD_SHORT_LINKS, field);
}

export const ISSUABLE_COURSE_LINKS = {
  ...AD_SHORT_LINKS,
  ...CHAT_SHORT_LINKS,
  landingPageQrLink: {
    label: "기본 랜딩 QR",
    sourceField: "landingPageLink",
    sourceLabel: "기본 랜딩페이지",
  },
  paymentLink: {
    label: "결제페이지 QR",
    sourceField: "basicPaymentPageLink",
    sourceLabel: "기본 결제페이지",
  },
  freeGiftShortLink: {
    label: "사후 세일즈 짧은 주소",
    sourceField: "freeGiftLink",
    sourceLabel: "사후 세일즈 링크",
  },
  googleLandingPageQrLink: { label: "구글 전용 랜딩 QR", sourceField: "googleLandingPageLink", sourceLabel: "구글 전용 랜딩" },
  paymentGuideShortLink: { label: "결제 안내 짧은 주소", sourceField: "paymentGuideLink", sourceLabel: "결제 안내 링크" },
  replayGuideShortLink: { label: "다시보기 안내문 짧은 주소", sourceField: "replayGuideLink", sourceLabel: "강의 다시보기 안내문" },
  communicationRoomShortLink: { label: "소통방 짧은 주소", sourceField: "communicationRoomLink", sourceLabel: "소통방" },
} as const;

export type IssuableCourseLinkField = keyof typeof ISSUABLE_COURSE_LINKS;

export const SURVEY_SHORT_LINKS = {
  surveyFormShortLink: { label: "참가자용 설문 링크", sourceLabel: "참가자용 설문", column: "form_short_url", source: "pre_question_form_link" },
  surveyAnswersShortLink: { label: "운영자용 답안지 링크", sourceLabel: "운영자용 답안지", column: "answers_short_url", source: "pre_question_responses_link" },
} as const;
export type SurveyLinkField = keyof typeof SURVEY_SHORT_LINKS;
export function isSurveyLinkField(field: string): field is SurveyLinkField {
  return Object.hasOwn(SURVEY_SHORT_LINKS, field);
}
export const ALL_COURSE_LINKS = { ...ISSUABLE_COURSE_LINKS, ...SURVEY_SHORT_LINKS };
export type CourseLinkField = keyof typeof ALL_COURSE_LINKS;

export function isIssuableCourseLinkField(field: string): field is IssuableCourseLinkField {
  return Object.hasOwn(ISSUABLE_COURSE_LINKS, field);
}
