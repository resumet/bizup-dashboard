import type { CourseOperationsInput } from "./types";
import { isTemporaryFreeChatUrl } from "./course-page-links";
import {
  isAllowedWebinarTime,
  isKoreaDateOnly,
  toKoreaDate,
} from "./schedule";
import { decodeReadableUrl } from "./youtube-channels";
import { normalizeRequiredTasks } from "./required-tasks";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

function text(value: unknown, label: string, maxLength: number, required = true) {
  const normalized = typeof value === "string" ? value.trim() : "";
  if (required && !normalized) throw new Error(`${label}을(를) 입력해 주세요.`);
  if (normalized.length > maxLength) {
    throw new Error(`${label}은(는) ${maxLength.toLocaleString()}자 이하여야 합니다.`);
  }
  return normalized;
}

function timestamp(value: unknown, label: string) {
  const normalized = text(value, label, 50);
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) throw new Error(`${label} 형식을 확인해 주세요.`);
  return parsed.toISOString();
}

function parseEntryCode(value: unknown, label: string) {
  const code = text(value, label, 6, false);
  if (code && code.length < 4) throw new Error(`${label}는 4~6글자여야 합니다.`);
  return code;
}

function url(
  value: unknown,
  label: string,
  required: boolean,
  decodeForStorage = false,
) {
  const normalized = text(value, label, 2_000, required);
  if (!normalized) return "";
  try {
    const parsed = new URL(normalized);
    if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error();
    const serialized = parsed.toString();
    return decodeForStorage ? decodeReadableUrl(serialized) : serialized;
  } catch {
    throw new Error(`${label}은(는) http 또는 https 주소여야 합니다.`);
  }
}

function ids(value: unknown) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((item): item is string => typeof item === "string"))]
    .map((item) => item.trim())
    .filter((item) => UUID_PATTERN.test(item));
}

function optionalId(value: unknown, label: string) {
  const normalized = typeof value === "string" ? value.trim() : "";
  if (!normalized) return "";
  if (!UUID_PATTERN.test(normalized)) throw new Error(`${label} 형식을 확인해 주세요.`);
  return normalized;
}

export function parseCourseOptions(value: unknown) {
  const rawOptions = Array.isArray(value) ? value : [];
  if (rawOptions.length > 50) throw new Error("강의 옵션은 최대 50개입니다.");

  return rawOptions.map((item, index) => {
    const option =
      typeof item === "object" && item !== null
        ? (item as Record<string, unknown>)
        : {};
    const listPrice = Number(option.listPrice);
    const salePrice = Number(option.salePrice);
    if (!Number.isSafeInteger(listPrice) || listPrice < 0) {
      throw new Error(`${index + 1}번 옵션의 정가를 0 이상의 원 단위로 입력해 주세요.`);
    }
    if (!Number.isSafeInteger(salePrice) || salePrice < 0) {
      throw new Error(`${index + 1}번 옵션의 할인가를 0 이상의 원 단위로 입력해 주세요.`);
    }
    if (salePrice > listPrice) {
      throw new Error(`${index + 1}번 옵션의 할인가가 정가보다 높습니다.`);
    }
    const groupChatLink = url(
      option.groupChatLink,
      `${index + 1}번 옵션 단톡방 주소`,
      false,
    );
    if (groupChatLink && !groupChatLink.startsWith("https://")) {
      throw new Error(`${index + 1}번 옵션 단톡방 주소는 https 주소여야 합니다.`);
    }
    return {
      name: text(option.name, `${index + 1}번 옵션명`, 120),
      listPrice,
      salePrice,
      groupChatLink,
      entryCode: parseEntryCode(option.entryCode, `${index + 1}번 옵션 입장코드`),
    };
  });
}

export function parseLiveVideos(liveVideos: unknown) {
  if (!Array.isArray(liveVideos)) throw new Error("영상 목록 형식을 확인해 주세요.");
  if (liveVideos.length > 50) {
    throw new Error("기존 라이브 영상 링크는 최대 50개입니다.");
  }
  return liveVideos.map((item, index) => {
    const video = typeof item === "object" && item !== null ? item as Record<string, unknown> : {};
    return {
      name: text(video.name, `${index + 1}번 라이브 영상 이름`, 200),
      videoUrl: url(video.videoUrl, `${index + 1}번 라이브 영상 주소`, true),
      note: text(video.note, `${index + 1}번 라이브 영상 비고`, 500, false),
    };
  });
}

export function parseCourseOperationsInput(
  value: unknown,
  parseOptions: { ignoreYoutubeAppearances?: boolean; requireFreeChatUrl?: boolean } = {},
): CourseOperationsInput {
  const input =
    typeof value === "object" && value !== null
      ? (value as Record<string, unknown>)
      : {};

  const options = parseCourseOptions(input.options);

  const appearances =
    !parseOptions.ignoreYoutubeAppearances && Array.isArray(input.youtubeAppearances)
      ? input.youtubeAppearances
      : [];
  if (appearances.length > 50) throw new Error("유튜브 출연 정보는 최대 50개입니다.");
  const customLinks = Array.isArray(input.customLinks) ? input.customLinks : [];
  if (customLinks.length > 30) {
    throw new Error("커스텀 링크는 최대 30개입니다.");
  }
  const rosterJobIds = ids(input.rosterJobIds);
  if (rosterJobIds.length > 50) {
    throw new Error("수강생 명단은 최대 50개까지 연결할 수 있습니다.");
  }

  const freeWebinarAt = timestamp(input.freeWebinarAt, "무료 웨비나 일시");
  if (!isAllowedWebinarTime(freeWebinarAt)) {
    throw new Error("무료 웨비나 시간을 선택해 주세요.");
  }
  const startsAt = timestamp(input.startsAt, "개강일");
  if (!isKoreaDateOnly(startsAt)) {
    throw new Error("개강일은 날짜만 입력해 주세요.");
  }
  if (toKoreaDate(startsAt) <= toKoreaDate(freeWebinarAt)) {
    throw new Error("개강일은 무료 웨비나 날짜 다음 날부터 선택해 주세요.");
  }

  const freeKakaoRoom1Link = url(input.freeKakaoRoom1Link, "무료단톡방1 주소", Boolean(parseOptions.requireFreeChatUrl));
  const temporaryChat = isTemporaryFreeChatUrl(freeKakaoRoom1Link);
  return {
    name: text(input.name, "강의명", 200),
    instructorName: text(input.instructorName, "강사명", 120),
    instructorNickname: text(input.instructorNickname, "강사 닉네임", 120, false),
    cohort: (() => {
      const value = typeof input.cohort === "string" ? input.cohort.trim() : "";
      if (value && !/^\d{1,6}$/u.test(value)) throw new Error("기수는 숫자만 입력할 수 있습니다.");
      return value;
    })(),
    freeWebinarAt,
    startsAt,
    earlyBirdEvent: text(input.earlyBirdEvent, "얼리버드 이벤트", 2_000, false),
    first50Event: text(input.first50Event, "선착순 50명 이벤트", 2_000, false),
    courseDifferentiation: text(
      input.courseDifferentiation,
      "강의 차별점",
      10_000,
      false,
    ),
    landingPageLink: url(input.landingPageLink, "기본 랜딩페이지 링크", false),
    googleLandingPageLink: url(input.googleLandingPageLink, "구글 전용 랜딩", false),
    googleLandingPageQrLink: url(input.googleLandingPageQrLink, "구글 전용 랜딩 QR", false),
    landingPageQrLink: url(input.landingPageQrLink, "기본 랜딩 QR", false),
    freeKakaoRoom1Link,
    freeKakaoRoom1ShortLink: temporaryChat ? "" : url(input.freeKakaoRoom1ShortLink, "무료단톡방1 단축주소", false),
    freeKakaoRoom2Link: temporaryChat ? "" : url(input.freeKakaoRoom2Link, "무료카톡방 2번 링크", false),
    freeKakaoRoom2ShortLink: temporaryChat ? "" : url(input.freeKakaoRoom2ShortLink, "무료단톡방2 단축주소", false),
    paidKakaoRoomLink: url(input.paidKakaoRoomLink, "유료수강생단톡방 링크", false),
    paidKakaoRoomEntryCode: parseEntryCode(input.paidKakaoRoomEntryCode, "유료수강생 단톡방 입장코드"),
    paidKakaoRoom2Link: url(input.paidKakaoRoom2Link, "(추가)유료수강생 단톡방 주소", false),
    paidKakaoRoom2EntryCode: parseEntryCode(input.paidKakaoRoom2EntryCode, "추가 단톡방 입장코드"),
    paidChatQuestionFormLink: url(input.paidChatQuestionFormLink, "유료수강생 단톡방 질문폼 주소", false),
    paidChatQuestionResponsesLink: url(input.paidChatQuestionResponsesLink, "유료수강생 단톡방 응답지 주소", false),
    communicationRoomLink: url(input.communicationRoomLink, "소통방 링크", false),
    communicationRoomShortLink: url(input.communicationRoomShortLink, "소통방 짧은 주소", false),
    paymentLink: url(input.paymentLink, "결제링크", false),
    basicPaymentPageLink: url(input.basicPaymentPageLink, "기본 결제페이지", false),
    inquiryLink: url(input.inquiryLink, "플친문의링크", false),
    curriculumLink: url(input.curriculumLink, "커리큘럼 보기 링크", false),
    preBlogLink1: url(input.preBlogLink1, "사전 블로그 링크 1", false),
    preBlogLink2: url(input.preBlogLink2, "사전 블로그 링크 2", false),
    freeGiftLink: url(
      input.freeGiftLink,
      "사후 세일즈 링크",
      false,
    ),
    freeGiftShortLink: url(input.freeGiftShortLink, "사후 세일즈 짧은 주소", false),
    googleAdShortLink: url(input.googleAdShortLink, "구글 광고 랜딩페이지 짧은 주소", false),
    kakaoAdShortLink: url(input.kakaoAdShortLink, "카카오 광고 랜딩페이지 짧은 주소", false),
    naverAdShortLink: url(input.naverAdShortLink, "네이버애즈 랜딩페이지 짧은 주소", false),
    paymentGuideShortLink: url(input.paymentGuideShortLink, "결제 안내 짧은 주소", false),
    replayGuideShortLink: url(input.replayGuideShortLink, "다시보기 안내문 짧은 주소", false),
    courseViewingLink: url(input.courseViewingLink, "강의 시청하기 링크", false),
    encoreZoomUrl: url(input.encoreZoomUrl, "앵콜 줌 주소", false),
    courseMaterialsLink: url(input.courseMaterialsLink, "강사자료 폴더 링크", false),
    freeGiftFolderLink: url(input.freeGiftFolderLink, "무료선물 폴더", false),
    courseCanvaLink: url(input.courseCanvaLink, "교안(캔바) 링크", false),
    preQuestionFormLink: url(input.preQuestionFormLink, "사전질문지 폼주소", false),
    preQuestionResponsesLink: url(input.preQuestionResponsesLink, "사전질문 응답지 주소", false),
    customLinks: customLinks.map((item, index) => {
      const customLink =
        typeof item === "object" && item !== null
          ? (item as Record<string, unknown>)
          : {};
      return {
        name: text(customLink.name, `${index + 1}번 커스텀 링크 이름`, 100),
        url: url(customLink.url, `${index + 1}번 커스텀 링크 주소`, true),
      };
    }),
    options,
    youtubeAppearances: appearances.map((item, index) => {
      const appearance =
        typeof item === "object" && item !== null
          ? (item as Record<string, unknown>)
          : {};
      return {
        channelName: text(appearance.channelName, `${index + 1}번 유튜브 채널명`, 200),
        channelUrl: url(
          appearance.channelUrl,
          `${index + 1}번 유튜브 채널 주소`,
          true,
          true,
        ),
        videoUrl: url(appearance.videoUrl, `${index + 1}번 영상 주소`, false),
        landingUtm: text(
          appearance.landingUtm,
          `${index + 1}번 랜딩 UTM`,
          2000,
          false,
        ),
      };
    }),
    liveVideos: parseLiveVideos(input.liveVideos ?? []),
    rosterJobIds,
    messageProjectIds: ids(input.messageProjectIds),
    freeAddressBookId: optionalId(
      input.freeAddressBookId,
      "무료강의 수강생 주소록",
    ),
    requiredTasks: normalizeRequiredTasks(input.requiredTasks),
  };
}
