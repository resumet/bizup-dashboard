// UI field bindings only. The provider's GET /short-link-types is the source of truth.
export const SHORT_LINK_TYPES = {
  landingPageQrLink: {
    typeKey: "landing",
    label: "기본 랜딩 QR",
    sourceField: "landingPageLink",
    sourceLabel: "기본 랜딩페이지",
  },
  paymentLink: {
    typeKey: "payment",
    label: "결제페이지 QR",
    sourceField: "basicPaymentPageLink",
    sourceLabel: "기본 결제페이지",
  },
  freeGiftShortLink: {
    typeKey: "aftersales",
    label: "사후 세일즈 짧은 주소",
    sourceField: "freeGiftLink",
    sourceLabel: "사후 세일즈 링크",
  },
} as const;

export type ShortLinkField = keyof typeof SHORT_LINK_TYPES;

// free_chat is the provider's existing switchable chat / YouTube / Zoom type.
export const FREE_CHAT_TYPE_KEY = "free_chat";
// Room 2 continues to use its separately registered provider type.
export const CHAT_SHORT_LINKS = {
  freeKakaoRoom1ShortLink: { label: "무료단톡방1 단축주소", sourceLabel: "무료단톡방1", sourceField: "freeKakaoRoom1Link", column: "free_kakao_room_1_link" },
  freeKakaoRoom2ShortLink: { label: "무료단톡방2 단축주소", sourceLabel: "무료단톡방2", sourceField: "freeKakaoRoom2Link", column: "free_kakao_room_2_link" },
} as const;

export type ChatShortLinkField = keyof typeof CHAT_SHORT_LINKS;
export function isChatShortLinkField(field: string): field is ChatShortLinkField {
  return Object.hasOwn(CHAT_SHORT_LINKS, field);
}

// These fields use the exact dedicated label in the live registry.
export const FIELD_SHORT_LINKS = {
  ...CHAT_SHORT_LINKS,
  googleLandingPageQrLink: { label: "구글 전용 랜딩 QR", sourceField: "googleLandingPageLink", sourceLabel: "구글 전용 랜딩" },
  paymentGuideShortLink: { label: "결제 안내 짧은 주소", sourceField: "paymentGuideLink", sourceLabel: "결제 안내 링크" },
  communicationRoomShortLink: { label: "소통방 짧은 주소", sourceField: "communicationRoomLink", sourceLabel: "소통방" },
} as const;

export type CourseShortLinkRequestField = keyof typeof FIELD_SHORT_LINKS;
export const ISSUABLE_COURSE_LINKS = { ...SHORT_LINK_TYPES, ...FIELD_SHORT_LINKS };
export type IssuableCourseLinkField = keyof typeof ISSUABLE_COURSE_LINKS;

export function isIssuableCourseLinkField(field: string): field is IssuableCourseLinkField {
  return Object.hasOwn(ISSUABLE_COURSE_LINKS, field);
}

export function isShortLinkField(field: string): field is ShortLinkField {
  return Object.hasOwn(SHORT_LINK_TYPES, field);
}

export function findShortLinkType(typeKey: string) {
  return [...Object.values(SHORT_LINK_TYPES), {
    typeKey: FREE_CHAT_TYPE_KEY, label: CHAT_SHORT_LINKS.freeKakaoRoom1ShortLink.label, sourceField: "freeKakaoRoom1Link",
  }].find(item => item.typeKey === typeKey);
}
