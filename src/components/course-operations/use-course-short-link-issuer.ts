"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { PaymentGuideLink } from "@/components/post-sales/course-payment-guide-link";
import { toast } from "@/components/ui/toast";
import { isTemporaryFreeChatUrl } from "@/lib/course-operations/course-page-links";
import { openableQuickLink } from "@/lib/course-operations/quick-links";
import type { CourseOperationsDraft } from "@/lib/course-operations/types";
import { issueCourseShortLink, ShortLinkIssueError } from "@/lib/short-links/browser";
import type { CourseFieldLinkRequest as LinkRequest, ExistingShortLink } from "@/lib/short-links/model";
import { ISSUABLE_COURSE_LINKS, isChatShortLinkField, type IssuableCourseLinkField } from "@/lib/short-links/types";

type CourseFieldLinkRequest = LinkRequest & { field: IssuableCourseLinkField };
type EditorLinks = { courseId?: string; draft: CourseOperationsDraft; paymentGuideLink?: PaymentGuideLink; replayGuidePublicUrl?: string };
type DuplicateReview = {
  request: CourseFieldLinkRequest;
  expiresAt: number;
  existingLinks: ExistingShortLink[];
  existingCount: number | null;
  notice?: string;
};

function matchesEditor(request: CourseFieldLinkRequest, editor: EditorLinks | null) {
  if (!editor || editor.courseId !== request.course_id || editor.draft[request.field].trim()) return false;
  if (isChatShortLinkField(request.field) && isTemporaryFreeChatUrl(editor.draft.freeKakaoRoom1Link)) return false;
  const source = ISSUABLE_COURSE_LINKS[request.field].sourceField;
  const url = source === "paymentGuideLink"
    ? editor.paymentGuideLink?.enabled && editor.paymentGuideLink.url
    : source === "replayGuideLink" ? editor.replayGuidePublicUrl : editor.draft[source];
  return openableQuickLink(url) === request.destination_url;
}

const reviewExpired = "중복 주소 확인 시간이 지났습니다. 발급 버튼을 다시 눌러 주세요.";

export function useCourseShortLinkIssuer(
  { courseId, draft, paymentGuideLink, replayGuidePublicUrl }: EditorLinks,
  onIssued: (field: IssuableCourseLinkField, shortUrl: string) => void,
) {
  const editor = useRef<EditorLinks | null>(null);
  const issuingQrRef = useRef(false);
  const [issuingQrField, setIssuingQrField] = useState<IssuableCourseLinkField | null>(null);
  const [review, setReview] = useState<DuplicateReview | null>(null);
  const requests = useRef(new Map<IssuableCourseLinkField, CourseFieldLinkRequest>());
  if (review && !matchesEditor(review.request, { courseId, draft, paymentGuideLink, replayGuidePublicUrl })) setReview(null);

  useLayoutEffect(() => {
    editor.current = { courseId, draft, paymentGuideLink, replayGuidePublicUrl };
    for (const [field, request] of requests.current) {
      if (!matchesEditor(request, editor.current)) requests.current.delete(field);
    }
    return () => { editor.current = null; };
  }, [courseId, draft, paymentGuideLink, replayGuidePublicUrl]);

  useEffect(() => {
    if (!review) return;
    const timer = window.setTimeout(() => {
      if (issuingQrRef.current) return;
      requests.current.delete(review.request.field);
      setReview(null);
      if (matchesEditor(review.request, editor.current)) toast(reviewExpired, { tone: "info" });
    }, Math.max(0, review.expiresAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [review]);

  function canApplyRequest(request: CourseFieldLinkRequest, expiresAt?: number) {
    if (issuingQrRef.current || !matchesEditor(request, editor.current) || requests.current.get(request.field) !== request) return false;
    if (expiresAt !== undefined && expiresAt <= Date.now()) {
      requests.current.delete(request.field);
      setReview(null);
      toast(reviewExpired, { tone: "info" });
      return false;
    }
    return true;
  }

  async function submit(request: CourseFieldLinkRequest, expiresAt?: number) {
    if (!canApplyRequest(request, expiresAt)) return;
    const { field } = request;
    issuingQrRef.current = true;
    setIssuingQrField(field);
    try {
      const result = await issueCourseShortLink(request);
      if (requests.current.get(field) !== request || !matchesEditor(request, editor.current)) return;
      requests.current.delete(field);
      onIssued(field, result.short_url);
      const warning = result.syncWarning ?? result.youtubeSyncWarning;
      if (warning) {
        toast(warning, { tone: "error" });
      } else if (field === "freeKakaoRoom1ShortLink") {
        toast(result.existing ? "기존 무료단톡방1 단축주소를 불러와 저장했습니다." : "무료단톡방1 단축주소를 발급하고 저장했습니다.");
      } else {
        toast(result.existing ? "기존 짧은 주소를 입력했습니다. 강의를 저장해 주세요." : "짧은 주소를 발급했습니다. 강의를 저장해 주세요.");
      }
      setReview(null);
    } catch (error) {
      if (requests.current.get(field) !== request || !matchesEditor(request, editor.current)) return;
      if (error instanceof ShortLinkIssueError && error.reviewToken) {
        const confirmation = { ...request, idempotencyKey: crypto.randomUUID(), reviewToken: error.reviewToken };
        requests.current.set(field, confirmation);
        setReview({
          request: confirmation,
          expiresAt: error.reviewExpiresAt ? Date.parse(error.reviewExpiresAt) : Date.now() + 10 * 60_000,
          existingLinks: error.existingLinks, existingCount: error.existingCount,
          notice: request.reviewToken ? error.message : undefined,
        });
        return;
      }
      const rejected = error instanceof ShortLinkIssueError && error.status < 500 && error.status !== 429;
      if (rejected || (expiresAt !== undefined && expiresAt <= Date.now())) {
        requests.current.delete(field);
        setReview(null);
      }
      toast(error instanceof Error ? error.message : "짧은 주소를 발급하지 못했습니다.", { tone: "error" });
    } finally {
      issuingQrRef.current = false;
      setIssuingQrField(null);
    }
  }

  function issueQr(field: IssuableCourseLinkField, destination: string) {
    if (!courseId) { toast("강의를 먼저 저장해 주세요.", { tone: "info" }); return; }
    if (!destination) { toast(`${ISSUABLE_COURSE_LINKS[field].sourceLabel}에 올바른 http/https 주소를 입력해 주세요.`, { tone: "error" }); return; }
    if (issuingQrRef.current) return;
    let request = requests.current.get(field);
    if (!request || request.reviewToken || request.course_id !== courseId || request.destination_url !== destination) {
      request = { course_id: courseId, field, destination_url: destination, idempotencyKey: crypto.randomUUID() };
      requests.current.set(field, request);
    }
    setReview(null);
    void submit(request);
  }

  function selectExistingLink(shortUrl: string) {
    if (!review || !canApplyRequest(review.request, review.expiresAt)) return;
    if (!review.existingLinks.some(link => link.shortUrl === shortUrl && link.status === "active")) return;
    const field = review.request.field;
    requests.current.delete(field);
    onIssued(field, shortUrl);
    toast("기존 짧은 주소를 입력했습니다. 강의를 저장해 주세요.");
    setReview(null);
  }

  return {
    issueQr, issuingQrField, issuingQrRef,
    review, selectExistingLink,
    confirmReview: () => { if (review) void submit(review.request, review.expiresAt); },
    cancelReview: () => {
      if (review && !issuingQrRef.current) {
        requests.current.delete(review.request.field);
        setReview(null);
      }
    },
  };
}
