"use client";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  FolderPlus,
  ImagePlus,
  Loader2,
  MessageSquareText,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import { CourseRosterSections } from "@/components/course-operations/course-roster-sections";
import { CourseNotesCard } from "@/components/course-operations/course-notes-card";
import { CourseLandingUtms } from "@/components/course-operations/course-landing-utms";
import { CourseShareDialog } from "@/components/course-operations/course-share-dialog";
import { CourseManagementMenu } from "@/components/course-operations/course-management-menu";
import { DropdownMenu, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { LinkCopyDialog } from "@/components/course-operations/link-copy-dialog";
import { COURSE_PAGE_LINKS, isTemporaryFreeChatUrl, TEMPORARY_FREE_CHAT_URL } from "@/lib/course-operations/course-page-links";
import { CHAT_SHORT_LINKS, SHORT_LINK_TYPES, isChatShortLinkField, isShortLinkField, type ChatShortLinkField, type ShortLinkField } from "@/lib/short-links/types";
import { issueCourseShortLink } from "@/lib/short-links/browser";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import type {
  AddressBookSummary,
  CourseRosterAnalysis,
  CourseMessageContentData,
  CourseSalesSectionData,
  CourseMessagesSectionData,
  CourseStudentsSectionData,
  CourseStudentPreview,
  CourseOperationsDraft,
  CourseVideosSectionData,
  FreeStudentPreview,
  LinkableMessageProject,
  LinkableRosterJob,
  YoutubeChannelSuggestion,
} from "@/lib/course-operations/types";
import type { CourseNote } from "@/lib/course-operations/notes";
import {
  courseBannerUrl,
  validateCourseBannerFile,
} from "@/lib/course-operations/banner";
import { createTemporaryCourseBannerFile } from "@/lib/course-operations/temporary-banner";
import {
  calculateDiscountRate,
  calculateEarlyBirdDiscountAmount,
  calculateTwelveMonthInstallment,
} from "@/lib/course-operations/pricing";
import {
  formatKoreaWeekday,
  koreaDateTimeToIso,
  koreaDateToIso,
  nextKoreaDate,
  toKoreaDate,
  toWebinarTime,
  WEBINAR_TIME_OPTIONS,
} from "@/lib/course-operations/schedule";
import {
  applyTaskDeadlines,
  formatDeadlineDate,
  getDeadlineProgress,
  TASK_DEADLINE_WEEKS,
} from "@/lib/course-operations/task-deadlines";
import { toast, ToastNotice } from "@/components/ui/toast";

function formatPrice(value: string) {
  const digits = value.replace(/\D/gu, "");
  return digits ? Number(digits).toLocaleString("ko-KR") : "";
}

function formatDiscountRate(listPrice: string, salePrice: string) {
  const rate = calculateDiscountRate(listPrice, salePrice);
  return rate === null ? "-" : `${rate}%`;
}

function formatCalculatedPrice(value: number | null, suffix = "원") {
  return value === null ? "-" : `${value.toLocaleString("ko-KR")}${suffix}`;
}

type CourseLinkFieldKey =
  | "landingPageLink"
  | "landingPageQrLink"
  | "freeKakaoRoom1Link"
  | ChatShortLinkField
  | "freeKakaoRoom2Link"
  | "paidKakaoRoomLink"
  | "paidChatQuestionFormLink"
  | "paidChatQuestionResponsesLink"
  | "communicationRoomLink"
  | "paymentLink"
  | "basicPaymentPageLink"
  | "inquiryLink"
  | "curriculumLink"
  | "preBlogLink1"
  | "preBlogLink2"
  | "freeGiftLink"
  | "courseViewingLink"
  | "courseMaterialsLink"
  | "courseCanvaLink"
  | "preQuestionFormLink"
  | "preQuestionResponsesLink";

const COURSE_LINK_GROUPS: Array<{ title: string; items: ReadonlyArray<{ field: CourseLinkFieldKey; label: string; required?: boolean }> }> = [
  { title: "강의 페이지", items: COURSE_PAGE_LINKS.map((link) => ({ ...link, required: true })) },
  { title: "소통링크", items: [
    { field: "freeKakaoRoom1Link", label: "무료단톡방1", required: true },
    { field: "freeKakaoRoom1ShortLink", label: CHAT_SHORT_LINKS.freeKakaoRoom1ShortLink.label, required: true },
    { field: "freeKakaoRoom2Link", label: "무료단톡방2" },
    { field: "freeKakaoRoom2ShortLink", label: CHAT_SHORT_LINKS.freeKakaoRoom2ShortLink.label },
    { field: "communicationRoomLink", label: "소통방" },
  ] },
  { title: "기타링크", items: [
    { field: "courseViewingLink", label: "유튜브 라이브 링크" },
    { field: "courseMaterialsLink", label: "강사자료 드라이브" },
    { field: "courseCanvaLink", label: "교안 (캔바)" },
    { field: "preQuestionFormLink", label: "사전질문지 폼주소" },
    { field: "preQuestionResponsesLink", label: "사전질문지 응답지 주소" },
  ] },
];

const PROMOTION_CONTENT_LINKS: Array<{ field: CourseLinkFieldKey; label: string }> = [
  { field: "preBlogLink1", label: "사전 블로그 링크 1" },
  { field: "preBlogLink2", label: "사전 블로그 링크 2" },
  { field: "freeGiftLink", label: "사후 세일즈 링크" },
];

function getOpenableLink(value: string) {
  try {
    const parsed = new URL(value);
    return ["http:", "https:"].includes(parsed.protocol)
      ? parsed.toString()
      : "";
  } catch {
    return "";
  }
}

function CourseLinkInput({
  field,
  label,
  value,
  onChange,
  action,
  required = false,
  disabled = false,
}: {
  field: CourseLinkFieldKey;
  label: string;
  value: string;
  onChange: (field: CourseLinkFieldKey, value: string) => void;
  action?: React.ReactNode;
  required?: boolean;
  disabled?: boolean;
}) {
  const openableLink = disabled ? "" : getOpenableLink(value);
  const inputId = `course-link-${field}`;
  return (
    <div className="grid min-w-0 gap-2">
      <Label htmlFor={inputId}>
        {label}
        {required && <span className="text-destructive" aria-hidden="true">(*)</span>}
      </Label>
      <div className="flex min-w-0 gap-2">
        <Input
          id={inputId}
          className="h-10 min-w-0 flex-1"
          type="url"
          required={required}
          disabled={disabled}
          inputMode="url"
          placeholder="https://"
          maxLength={2_000}
          value={value}
          onChange={(event) => onChange(field, event.target.value)}
        />
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-10 shrink-0"
          aria-label={`${label} 열기`}
          disabled={!openableLink}
          asChild={Boolean(openableLink)}
        >
          {openableLink ? (
            <a href={openableLink} target="_blank" rel="noopener noreferrer">
              <ExternalLink />
            </a>
          ) : (
            <span><ExternalLink /></span>
          )}
        </Button>
        {action}
      </div>
    </div>
  );
}

type CourseEditorTab =
  | "information"
  | "sales"
  | "students"
  | "messages"
  | "videos";
type DeferredCourseEditorTab = Exclude<
  CourseEditorTab,
  "information"
>;
type SectionLoadStatus = "idle" | "loading" | "loaded" | "error";

function DeferredSectionState({
  status,
  error,
  onRetry,
}: {
  status: SectionLoadStatus;
  error?: string;
  onRetry: () => void;
}) {
  if (status === "error") {
    return (
      <div className="flex min-h-52 flex-col items-center justify-center rounded-xl border border-destructive/30 bg-destructive/5 p-6 text-center">
        <p className="font-medium text-destructive">상세 정보를 불러오지 못했습니다</p>
        <p className="mt-1 text-sm text-muted-foreground">
          {error || "잠시 후 다시 시도해 주세요."}
        </p>
        <Button type="button" variant="outline" className="mt-4" onClick={onRetry}>
          다시 불러오기
        </Button>
      </div>
    );
  }

  return (
    <div
      className="flex min-h-52 items-center justify-center rounded-xl border border-dashed"
      aria-busy="true"
    >
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="animate-spin" />
        상세 정보를 불러오는 중입니다.
      </div>
    </div>
  );
}

function CourseCustomLinkInput({
  index,
  name,
  url,
  onChange,
  onDelete,
}: {
  index: number;
  name: string;
  url: string;
  onChange: (index: number, patch: { name?: string; url?: string }) => void;
  onDelete: (index: number) => void;
}) {
  const openableLink = getOpenableLink(url);
  return (
    <div className="grid gap-3 border-t py-4 first:border-t-0 md:grid-cols-[12rem_minmax(0,1fr)_auto] md:items-end">
      <div className="grid gap-2">
        <Label htmlFor={`custom-link-name-${index}`}>이름</Label>
        <Input
          id={`custom-link-name-${index}`}
          className="h-10"
          placeholder="링크 이름"
          maxLength={100}
          value={name}
          onChange={(event) => onChange(index, { name: event.target.value })}
        />
      </div>
      <div className="grid min-w-0 gap-2">
        <Label htmlFor={`custom-link-url-${index}`}>주소</Label>
        <Input
          id={`custom-link-url-${index}`}
          className="h-10 min-w-0"
          type="url"
          inputMode="url"
          placeholder="https://"
          maxLength={2_000}
          value={url}
          onChange={(event) => onChange(index, { url: event.target.value })}
        />
      </div>
      <div className="flex gap-2 md:justify-end">
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-10"
          aria-label={`${name || `${index + 1}번 커스텀 링크`} 열기`}
          disabled={!openableLink}
          asChild={Boolean(openableLink)}
        >
          {openableLink ? (
            <a href={openableLink} target="_blank" rel="noopener noreferrer">
              <ExternalLink />
            </a>
          ) : (
            <span>
              <ExternalLink />
            </span>
          )}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-10 text-destructive hover:text-destructive"
          aria-label={`${name || `${index + 1}번 커스텀 링크`} 삭제`}
          onClick={() => onDelete(index)}
        >
          <Trash2 />
        </Button>
      </div>
    </div>
  );
}

export function CourseOperationsEditor({
  courseId,
  sourceScheduleDraftId,
  initialDraft,
  initialBannerUrl = "",
  rosterJobs = [],
  messageProjects = [],
  addressBooks = [],
  paidStudentPreview = [],
  paidRosterAnalysis,
  freeStudentPreview = [],
  currentUserId = "",
  currentUserEmail = "",
  initialNotes = [],
  notesLoadError,
  loadError,
  deferDetailSections = false,
  replayGuideLink,
  paymentGuideLink,
  detailLayout,
}: {
  courseId?: string;
  sourceScheduleDraftId?: string;
  initialDraft: CourseOperationsDraft;
  initialBannerUrl?: string;
  rosterJobs?: LinkableRosterJob[];
  messageProjects?: LinkableMessageProject[];
  addressBooks?: AddressBookSummary[];
  youtubeChannelSuggestions?: YoutubeChannelSuggestion[];
  paidStudentPreview?: CourseStudentPreview[];
  paidRosterAnalysis?: CourseRosterAnalysis;
  freeStudentPreview?: FreeStudentPreview[];
  currentUserId?: string;
  currentUserEmail?: string;
  initialNotes?: CourseNote[];
  notesLoadError?: string;
  loadError?: string;
  deferDetailSections?: boolean;
  replayGuideLink?: React.ReactNode;
  paymentGuideLink?: React.ReactNode;
  detailLayout?: { heading: React.ReactNode; notice: React.ReactNode };
}) {
  const router = useRouter();
  const [draft, setDraft] = useState(() => {
    const freeWebinarAt = toKoreaDate(initialDraft.freeWebinarAt);
    return {
      ...initialDraft,
      messageProjectIds: initialDraft.messageProjectIds.slice(0, 1),
      freeWebinarAt,
      freeWebinarTime: toWebinarTime(initialDraft.freeWebinarAt),
      startsAt: toKoreaDate(initialDraft.startsAt),
      requiredTasks: applyTaskDeadlines(
        initialDraft.requiredTasks,
        freeWebinarAt,
      ),
    };
  });
  const [saving, setSaving] = useState(false);
  const [creatingDrive, setCreatingDrive] = useState(false);
  const savedMaterialsLink = useRef(initialDraft.courseMaterialsLink);
  const [issuingQrField, setIssuingQrField] = useState<ShortLinkField | ChatShortLinkField | null>(null);
  const issuingQrRef = useRef(false);
  const [savedBannerUrl, setSavedBannerUrl] = useState(initialBannerUrl);
  const [bannerSelection, setBannerSelection] = useState<{
    file: File;
    previewUrl: string;
  } | null>(null);
  const [bannerRemoved, setBannerRemoved] = useState(false);
  const [creatingTemporaryBanner, setCreatingTemporaryBanner] = useState(false);
  const [error, setError] = useState("");
  const [copiedMessagePosition, setCopiedMessagePosition] = useState<
    number | null
  >(null);
  const [notice, setNotice] = useState("");
  const [activeTab, setActiveTab] = useState<CourseEditorTab>("information");
  const [loadedRosterJobs, setLoadedRosterJobs] = useState(rosterJobs);
  const [loadedMessageProjects, setLoadedMessageProjects] =
    useState(messageProjects);
  const [messageContentLoadingId, setMessageContentLoadingId] = useState("");
  const [loadedAddressBooks, setLoadedAddressBooks] = useState(addressBooks);
  const [loadedPaidStudentPreview, setLoadedPaidStudentPreview] =
    useState(paidStudentPreview);
  const [loadedPaidRosterAnalysis, setLoadedPaidRosterAnalysis] =
    useState(paidRosterAnalysis);
  const [loadedFreeStudentPreview, setLoadedFreeStudentPreview] =
    useState(freeStudentPreview);
  const [sectionStatuses, setSectionStatuses] = useState<
    Record<DeferredCourseEditorTab, SectionLoadStatus>
  >(() => ({
    sales: deferDetailSections ? "idle" : "loaded",
    students: deferDetailSections ? "idle" : "loaded",
    messages: deferDetailSections ? "idle" : "loaded",
    videos: deferDetailSections ? "idle" : "loaded",
  }));
  const [sectionErrors, setSectionErrors] = useState<
    Partial<Record<DeferredCourseEditorTab, string>>
  >({});
  const loadingSectionsRef = useRef(new Set<DeferredCourseEditorTab>());
  const bannerInputRef = useRef<HTMLInputElement>(null);
  const previousFreeChatUrl = useRef("");
  const temporaryFreeChat = isTemporaryFreeChatUrl(draft.freeKakaoRoom1Link);
  function isLinkDisabled(field: CourseLinkFieldKey) {
    return temporaryFreeChat && (field === "freeKakaoRoom2Link" || isChatShortLinkField(field));
  }
  const missingLinks = COURSE_LINK_GROUPS.flatMap(({ items }) =>
    items.filter(({ required, field }) => required && !isLinkDisabled(field) && !draft[field]?.trim()),
  );

  useEffect(() => {
    const previewUrl = bannerSelection?.previewUrl;
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [bannerSelection]);

  async function loadDetailSection(section: DeferredCourseEditorTab) {
    if (
      !courseId ||
      !deferDetailSections ||
      sectionStatuses[section] === "loaded" ||
      loadingSectionsRef.current.has(section)
    ) return;

    loadingSectionsRef.current.add(section);
    setSectionStatuses((current) => ({ ...current, [section]: "loading" }));
    setSectionErrors((current) => ({ ...current, [section]: undefined }));

    try {
      const selectedMessageProjectId = draft.messageProjectIds[0] ?? "";
      const query = new URLSearchParams({ section });
      if (section === "messages" && selectedMessageProjectId) {
        query.set("messageProjectId", selectedMessageProjectId);
      }
      const response = await fetch(
        `/api/course-operations/${courseId}?${query.toString()}`,
        { cache: "no-store" },
      );
      const body = (await response.json()) as
        | CourseSalesSectionData
        | CourseStudentsSectionData
        | CourseMessagesSectionData
        | CourseVideosSectionData
        | { message?: string };
      if (!response.ok) {
        throw new Error(
          "message" in body && body.message
            ? body.message
            : "상세 정보를 불러오지 못했습니다.",
        );
      }

      if (section === "sales") {
        const sales = body as CourseSalesSectionData;
        setDraft((current) => ({
          ...current,
          earlyBirdEvent: sales.earlyBirdEvent,
          first50Event: sales.first50Event,
          courseDifferentiation: sales.courseDifferentiation,
          options: sales.options,
        }));
      } else if (section === "students") {
        const students = body as CourseStudentsSectionData;
        setLoadedRosterJobs(students.rosterJobs);
        setLoadedAddressBooks(students.addressBooks);
        setLoadedPaidStudentPreview(students.paidStudentPreview);
        setLoadedPaidRosterAnalysis(students.paidRosterAnalysis);
        setLoadedFreeStudentPreview(students.freeStudentPreview);
      } else if (section === "messages") {
        setLoadedMessageProjects(
          (body as CourseMessagesSectionData).messageProjects,
        );
      } else {
        const videos = body as CourseVideosSectionData;
        setDraft((current) => ({
          ...current,
          youtubeAppearances: videos.youtubeAppearances,
          liveVideos: videos.liveVideos,
        }));
      }
      setSectionStatuses((current) => ({
        ...current,
        [section]: "loaded",
      }));
    } catch (reason: unknown) {
      setSectionErrors((current) => ({
        ...current,
        [section]:
          reason instanceof Error
            ? reason.message
            : "상세 정보를 불러오지 못했습니다.",
      }));
      setSectionStatuses((current) => ({
        ...current,
        [section]: "error",
      }));
    } finally {
      loadingSectionsRef.current.delete(section);
    }
  }

  function changeTab(value: string) {
    const nextTab = value as CourseEditorTab;
    setActiveTab(nextTab);
    if (nextTab === "information") {
      void loadDetailSection("videos");
    } else {
      void loadDetailSection(nextTab);
    }
  }

  useEffect(() => {
    if (activeTab === "information") {
      if (courseId) void loadDetailSection("sales");
      void loadDetailSection("videos");
    } else if (activeTab === "students") {
      void loadDetailSection("students");
    }
    // loadDetailSection is intentionally recreated with the editor state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, courseId]);

  async function selectMessageProject(messageProjectId: string) {
    setDraft((current) => ({
      ...current,
      messageProjectIds: [messageProjectId],
    }));
    const project = loadedMessageProjects.find(
      (item) => item.id === messageProjectId,
    );
    if (!courseId || project?.resources_loaded) return;

    setMessageContentLoadingId(messageProjectId);
    try {
      const query = new URLSearchParams({
        section: "message-content",
        messageProjectId,
      });
      const response = await fetch(
        `/api/course-operations/${courseId}?${query.toString()}`,
        { cache: "no-store" },
      );
      const body = (await response.json()) as
        | CourseMessageContentData
        | { message?: string };
      if (!response.ok) {
        throw new Error(
          "message" in body && body.message
            ? body.message
            : "문자 내용을 불러오지 못했습니다.",
        );
      }
      const content = body as CourseMessageContentData;
      setLoadedMessageProjects((current) =>
        current.map((item) =>
          item.id === content.projectId
            ? {
                ...item,
                resources_loaded: true,
                message_studio_resources: content.resources,
              }
            : item,
        ),
      );
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "문자 내용을 불러오지 못했습니다.",
      );
    } finally {
      setMessageContentLoadingId("");
    }
  }

  function retrySection(section: DeferredCourseEditorTab) {
    void loadDetailSection(section);
  }

  async function createMaterialsDrive() {
    if (!courseId || creatingDrive || saving) return;
    if (draft.name !== initialDraft.name || draft.instructorName !== initialDraft.instructorName ||
        draft.cohort !== initialDraft.cohort || draft.freeWebinarAt !== toKoreaDate(initialDraft.freeWebinarAt) ||
        draft.courseMaterialsLink !== savedMaterialsLink.current) {
      toast("강의 기본 정보와 강사자료 드라이브 주소 변경사항을 먼저 저장해 주세요.", { tone: "info" });
      return;
    }
    setCreatingDrive(true);
    try {
      const response = await fetch(`/api/course-operations/${courseId}/materials-drive`, { method: "POST" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "드라이브 생성에 실패했습니다.");
      savedMaterialsLink.current = result.url;
      setDraft(current => ({ ...current, courseMaterialsLink: result.url }));
      toast(result.existing ? "이미 등록된 드라이브 주소를 불러왔습니다." : "드라이브를 생성하고 강사자료 드라이브에 저장했습니다.");
      router.refresh();
    } catch (error) {
      toast(error instanceof Error ? error.message : "드라이브 생성에 실패했습니다.", { tone: "error" });
    } finally {
      setCreatingDrive(false);
    }
  }

  async function issueQr(field: string) {
    if (!isShortLinkField(field) && !isChatShortLinkField(field)) return;
    if (temporaryFreeChat && isChatShortLinkField(field)) return;
    if (issuingQrRef.current) return;
    if (!courseId) { toast("강의를 먼저 저장해 주세요.", { tone: "info" }); return; }
    const config = isChatShortLinkField(field) ? CHAT_SHORT_LINKS[field] : SHORT_LINK_TYPES[field];
    const destinationUrl = getOpenableLink(draft[config.sourceField].trim());
    if (!destinationUrl) { toast(`${config.sourceLabel}에 올바른 http/https 주소를 입력해 주세요.`, { tone: "error" }); return; }
    issuingQrRef.current = true;
    setIssuingQrField(field);
    try {
      const result = await issueCourseShortLink(isChatShortLinkField(field) ? {
        course_id: courseId, field, destination_url: destinationUrl, idempotencyKey: crypto.randomUUID(),
      } : {
        course_id: courseId, type_key: SHORT_LINK_TYPES[field].typeKey,
        destination_url: destinationUrl, name: `${draft.name || "강의"} ${config.label}`.slice(0, 120),
      });
      setDraft(current => ({ ...current, [field]: result.short_url }));
      if (field === "freeKakaoRoom1ShortLink") {
        toast(result.existing ? "기존 무료단톡방1 단축주소를 불러와 저장했습니다. 연결 주소는 변경되지 않습니다." : "무료단톡방1 단축주소를 발급하고 저장했습니다.");
      } else {
        toast(result.existing ? "기존 짧은 주소를 입력했습니다. 강의를 저장해 주세요." : "짧은 주소를 발급했습니다. 강의를 저장해 주세요.");
      }
    } catch (cause) {
      toast(cause instanceof Error ? cause.message : "짧은 주소를 발급하지 못했습니다.", { tone: "error" });
    } finally {
      issuingQrRef.current = false;
      setIssuingQrField(null);
    }
  }

  function updateField(
    field: Exclude<
      keyof CourseOperationsDraft,
      | "options"
      | "youtubeAppearances"
      | "liveVideos"
      | "rosterJobIds"
      | "messageProjectIds"
      | "customLinks"
      | "requiredTasks"
    >,
    value: string,
  ) {
    setDraft((current) => {
      const earliestStartDate = field === "freeWebinarAt"
        ? nextKoreaDate(value)
        : "";
      return {
        ...current,
        [field]: value,
        ...(field === "freeWebinarAt"
          ? {
              requiredTasks: applyTaskDeadlines(current.requiredTasks, value),
              startsAt: current.startsAt && current.startsAt < earliestStartDate
                ? ""
                : current.startsAt,
            }
          : {}),
      };
    });
  }

  function selectBanner(file: File | undefined) {
    if (!file) return;
    try {
      validateCourseBannerFile(file);
      setError("");
      setBannerSelection({ file, previewUrl: URL.createObjectURL(file) });
      setBannerRemoved(false);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "배너 이미지를 선택하지 못했습니다.",
      );
    } finally {
      if (bannerInputRef.current) bannerInputRef.current.value = "";
    }
  }

  function removeBanner() {
    setBannerSelection(null);
    setBannerRemoved(true);
  }

  async function createTemporaryBanner() {
    setCreatingTemporaryBanner(true);
    setError("");
    setNotice("");
    try {
      const file = await createTemporaryCourseBannerFile({
        title: draft.name,
        instructorName: draft.instructorName,
        webinarDate: draft.freeWebinarAt,
      });
      validateCourseBannerFile(file);
      setBannerSelection({ file, previewUrl: URL.createObjectURL(file) });
      setBannerRemoved(false);
      setNotice("임시 배너를 제작했습니다. 강의 저장을 누르면 반영됩니다.");
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "임시 배너 이미지를 만들지 못했습니다.",
      );
    } finally {
      setCreatingTemporaryBanner(false);
    }
  }

  function addCustomLink() {
    setDraft((current) => ({
      ...current,
      customLinks: [...current.customLinks, { name: "", url: "" }],
    }));
  }

  function updateCustomLink(
    index: number,
    patch: { name?: string; url?: string },
  ) {
    setDraft((current) => ({
      ...current,
      customLinks: current.customLinks.map((link, linkIndex) =>
        linkIndex === index ? { ...link, ...patch } : link,
      ),
    }));
  }

  function deleteCustomLink(index: number) {
    setDraft((current) => ({
      ...current,
      customLinks: current.customLinks.filter(
        (_, linkIndex) => linkIndex !== index,
      ),
    }));
  }

  function updateRequiredTask(
    key: CourseOperationsDraft["requiredTasks"][number]["key"],
    patch: Partial<
      Pick<
        CourseOperationsDraft["requiredTasks"][number],
        "dueDate" | "completed"
      >
    >,
  ) {
    setDraft((current) => ({
      ...current,
      requiredTasks: current.requiredTasks.map((task) =>
        task.key === key ? { ...task, ...patch } : task,
      ),
    }));
  }

  function updateLiveVideo(
    index: number,
    patch: Partial<CourseOperationsDraft["liveVideos"][number]>,
  ) {
    setDraft((current) => ({
      ...current,
      liveVideos: current.liveVideos.map((item, itemIndex) =>
        itemIndex === index ? { ...item, ...patch } : item,
      ),
    }));
  }

  async function saveCourse() {
    if (issuingQrRef.current || creatingDrive) return;
    if (!courseId && !draft.freeKakaoRoom1Link?.trim()) {
      changeTab("information");
      toast("무료단톡방1 주소를 입력하거나 임시를 체크해 주세요.", { tone: "error" });
      requestAnimationFrame(() => document.getElementById("course-link-freeKakaoRoom1Link")?.focus());
      return;
    }
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const payload = {
        ...draft,
        courseMaterialsLink: courseId && draft.courseMaterialsLink === savedMaterialsLink.current
          ? undefined : draft.courseMaterialsLink,
        ...(sourceScheduleDraftId ? { sourceScheduleDraftId } : {}),
        freeWebinarAt: koreaDateTimeToIso(
          draft.freeWebinarAt,
          draft.freeWebinarTime,
        ),
        startsAt: koreaDateToIso(draft.startsAt),
        options: draft.options.map((option) => ({
          ...option,
          listPrice: option.listPrice.replace(/\D/gu, ""),
          salePrice: option.salePrice.replace(/\D/gu, ""),
        })),
        loadedDetailSections: {
          sales: sectionStatuses.sales === "loaded",
          videos: sectionStatuses.videos === "loaded",
        },
      };
      const hasBannerMutation = Boolean(bannerSelection || bannerRemoved);
      const form = hasBannerMutation ? new FormData() : null;
      if (form) {
        form.set("course", JSON.stringify(payload));
        if (bannerSelection) form.set("banner", bannerSelection.file);
        if (bannerRemoved) form.set("removeBanner", "true");
      }
      const response = await fetch(
        courseId
          ? `/api/course-operations/${courseId}`
          : "/api/course-operations",
        {
          method: courseId ? "PATCH" : "POST",
          headers: form ? undefined : { "Content-Type": "application/json" },
          body: form ?? JSON.stringify(payload),
        },
      );
      const body = await response.json();
      if (!response.ok) {
        throw new Error(body.message ?? "강의 정보를 저장하지 못했습니다.");
      }
      if (!courseId) {
        toast("강의를 만들었습니다.");
        router.push(`/services/course-operations/${body.id}`);
        return;
      }
      savedMaterialsLink.current = draft.courseMaterialsLink;
      if (bannerSelection) {
        setSavedBannerUrl(courseBannerUrl(courseId, new Date().toISOString()));
      } else if (bannerRemoved) {
        setSavedBannerUrl("");
      }
      setBannerSelection(null);
      setBannerRemoved(false);
      setNotice("강의 정보와 연결 항목을 저장했습니다.");
      router.refresh();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "강의 정보를 저장하지 못했습니다.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function copyMessage(position: number, message: string) {
    try {
      await navigator.clipboard.writeText(message);
      setCopiedMessagePosition(position);
      window.setTimeout(() => {
        setCopiedMessagePosition((current) =>
          current === position ? null : current,
        );
      }, 1200);
    } catch {
      setError("문자 내용을 복사하지 못했습니다. 다시 시도해 주세요.");
    }
  }

  const selectedMessageProject = loadedMessageProjects.find(
    (project) => project.id === draft.messageProjectIds[0],
  );
  const selectedMessageGeneratedCount = selectedMessageProject
    ? (selectedMessageProject.generated_count ??
      selectedMessageProject.message_studio_resources.filter((resource) =>
        resource.generated_text.trim(),
      ).length)
    : 0;
  const selectedMessageResources = selectedMessageProject
    ? selectedMessageProject.message_studio_resources
        .filter((resource) => resource.generated_text.trim())
        .toSorted((left, right) => left.position - right.position)
    : [];
  const courseMaterialsOpenableLink = getOpenableLink(
    draft.courseMaterialsLink,
  );
  const bannerPreviewUrl = bannerSelection?.previewUrl ??
    (bannerRemoved ? "" : savedBannerUrl);
  const webinarWeekday = formatKoreaWeekday(draft.freeWebinarAt);
  const startWeekday = formatKoreaWeekday(draft.startsAt);

  const salesEventsCard = (
    <Card className="py-0">
      <details className="group/events">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-4 font-medium focus-visible:outline-offset-[-3px] [&::-webkit-details-marker]:hidden">
          판매 이벤트
          <ChevronDown aria-hidden="true" className="size-4 shrink-0 transition-transform group-open/events:rotate-180" />
        </summary>
        <CardContent className="grid gap-5 pb-4 sm:grid-cols-2">
          <p className="text-sm text-muted-foreground sm:col-span-2">기간, 혜택, 제공 조건을 자유롭게 기록합니다.</p>
          <div className="grid gap-2">
            <Label htmlFor="early-bird-event">얼리버드 이벤트</Label>
            <Textarea
              id="early-bird-event"
              className="h-32 min-h-32 max-h-32 resize-none overflow-y-auto field-sizing-fixed"
              placeholder="예: 9월 1일까지 10만원 할인"
              maxLength={2_000}
              value={draft.earlyBirdEvent}
              onChange={(event) =>
                updateField("earlyBirdEvent", event.target.value)
              }
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="first-50-event">선착순 50명 이벤트</Label>
            <Textarea
              id="first-50-event"
              className="h-32 min-h-32 max-h-32 resize-none overflow-y-auto field-sizing-fixed"
              placeholder="예: 워크북과 1:1 피드백 제공"
              maxLength={2_000}
              value={draft.first50Event}
              onChange={(event) =>
                updateField("first50Event", event.target.value)
              }
            />
          </div>
          <div className="grid gap-2 sm:col-span-2">
            <Label htmlFor="course-differentiation">
              강의 차별점을 상세하게 기재
            </Label>
            <Textarea
              id="course-differentiation"
              className="h-48 min-h-48 resize-y field-sizing-fixed"
              placeholder="다른 강의와 구분되는 특징, 제공 가치와 수강생이 얻게 될 변화를 상세하게 기재해 주세요."
              maxLength={10_000}
              value={draft.courseDifferentiation}
              onChange={(event) =>
                updateField("courseDifferentiation", event.target.value)
              }
            />
            <p className="text-right text-xs text-muted-foreground">
              {draft.courseDifferentiation.length.toLocaleString()} / 10,000자
            </p>
          </div>
        </CardContent>
      </details>
    </Card>
  );
  const courseOptionsCard = (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle>강의 옵션과 가격</CardTitle>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              setDraft((current) => ({
                ...current,
                options: [
                  ...current.options,
                  {
                    name: "",
                    listPrice: "",
                    salePrice: "",
                    groupChatLink: "",
                    entryCode: "",
                  },
                ],
              }))
            }
          >
            <Plus />
            옵션 추가
          </Button>
        </div>
        <CardDescription>
          정상가와 판매가를 입력하면 할인금액과 12개월 무이자 월 납부액을
          자동으로 계산합니다.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="pb-1">
          <div className="space-y-2">
            {draft.options.length > 0 ? (
              <div className="hidden grid-cols-[minmax(120px,0.8fr)_110px_110px_64px_130px_140px_minmax(180px,1fr)_90px_44px] items-center gap-2 px-1 text-xs font-medium text-muted-foreground xl:grid">
                <span>옵션명</span>
                <span>정상가</span>
                <span>판매가</span>
                <span>할인율</span>
                <span>얼리버드 할인금액</span>
                <span>12개월 무이자</span>
                <span>단톡방 주소</span>
                <span>입장코드</span>
                <span className="sr-only">삭제</span>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
                등록된 옵션이 없습니다. 옵션 없이도 강의를 만들 수 있습니다.
              </div>
            )}
            {draft.options.map((option, index) => (
              <div
                key={`option-${index}`}
                className="grid grid-cols-1 items-center gap-2 xl:grid-cols-[minmax(120px,0.8fr)_110px_110px_64px_130px_140px_minmax(180px,1fr)_90px_44px]"
              >
                <Input
                  id={`option-name-${index}`}
                  className="h-10 text-sm"
                  aria-label={`${index + 1}번 옵션명`}
                  placeholder="예: 기본 과정"
                  value={option.name}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      options: current.options.map((item, itemIndex) =>
                        itemIndex === index
                          ? { ...item, name: event.target.value }
                          : item,
                      ),
                    }))
                  }
                />
                <Input
                  id={`list-price-${index}`}
                  className="h-10 text-right"
                  aria-label={`${index + 1}번 옵션 정상가`}
                  inputMode="numeric"
                  placeholder="0"
                  value={formatPrice(option.listPrice)}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      options: current.options.map((item, itemIndex) =>
                        itemIndex === index
                          ? {
                              ...item,
                              listPrice: event.target.value.replace(
                                /\D/gu,
                                "",
                              ),
                            }
                          : item,
                      ),
                    }))
                  }
                />
                <Input
                  id={`sale-price-${index}`}
                  className="h-10 text-right"
                  aria-label={`${index + 1}번 옵션 판매가`}
                  inputMode="numeric"
                  placeholder="0"
                  value={formatPrice(option.salePrice)}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      options: current.options.map((item, itemIndex) =>
                        itemIndex === index
                          ? {
                              ...item,
                              salePrice: event.target.value.replace(
                                /\D/gu,
                                "",
                              ),
                            }
                          : item,
                      ),
                    }))
                  }
                />
                <Badge
                  variant="outline"
                  className="h-8 justify-center font-mono text-xs"
                >
                  {formatDiscountRate(option.listPrice, option.salePrice)}
                </Badge>
                <div
                  className="flex h-10 items-center justify-between rounded-md border bg-muted/30 px-3 font-mono text-xs xl:justify-end"
                  aria-label={`${index + 1}번 옵션 얼리버드 할인금액`}
                >
                  <span className="text-muted-foreground xl:hidden">
                    얼리버드 할인
                  </span>
                  <span>
                    {formatCalculatedPrice(
                      calculateEarlyBirdDiscountAmount(
                        option.listPrice,
                        option.salePrice,
                      ),
                    )}
                  </span>
                </div>
                <div
                  className="flex h-10 items-center justify-between rounded-md border bg-muted/30 px-3 font-mono text-xs xl:justify-end"
                  aria-label={`${index + 1}번 옵션 12개월 무이자 월 납부액`}
                >
                  <span className="text-muted-foreground xl:hidden">
                    12개월 무이자
                  </span>
                  <span>
                    {formatCalculatedPrice(
                      calculateTwelveMonthInstallment(
                        option.listPrice,
                        option.salePrice,
                      ),
                      "원/월",
                    )}
                  </span>
                </div>
                <Input
                  id={`group-chat-link-${index}`}
                  className="h-10"
                  aria-label={`${index + 1}번 옵션 단톡방 주소`}
                  type="url"
                  placeholder="https://open.kakao.com/o/..."
                  value={option.groupChatLink}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      options: current.options.map((item, itemIndex) =>
                        itemIndex === index
                          ? { ...item, groupChatLink: event.target.value }
                          : item,
                      ),
                    }))
                  }
                />
                <Input
                  id={`entry-code-${index}`}
                  className="h-10"
                  aria-label={`${index + 1}번 옵션 입장코드`}
                  placeholder="4~6글자"
                  maxLength={6}
                  value={option.entryCode}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      options: current.options.map((item, itemIndex) =>
                        itemIndex === index
                          ? { ...item, entryCode: event.target.value }
                          : item,
                      ),
                    }))
                  }
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="text-destructive hover:text-destructive"
                  aria-label={`${index + 1}번 옵션 삭제`}
                  onClick={() =>
                    setDraft((current) => ({
                      ...current,
                      options: current.options.filter(
                        (_, itemIndex) => itemIndex !== index,
                      ),
                    }))
                  }
                >
                  <Trash2 />
                </Button>
              </div>
            ))}
          </div>
        </div>
      </CardContent>
    </Card>
  );
  const salesSections = sectionStatuses.sales === "loaded" ? (
    <div className="min-w-0 space-y-6">
      {courseId ? <>{courseOptionsCard}{salesEventsCard}</> : <>{salesEventsCard}{courseOptionsCard}</>}
    </div>
  ) : (
    <DeferredSectionState status={sectionStatuses.sales} error={sectionErrors.sales} onRetry={() => retrySection("sales")} />
  );

  const actions = (
    <div className="flex flex-wrap gap-2">
      <CourseShareDialog
        onOpen={() => void loadDetailSection("videos")}
        data={{
          name: draft.name,
          instructorName: draft.instructorName,
          freeWebinarDate: draft.freeWebinarAt,
          freeWebinarTime: draft.freeWebinarTime,
          startsDate: draft.startsAt,
          earlyBirdEvent: draft.earlyBirdEvent,
          first50Event: draft.first50Event,
          landingPageLink: draft.landingPageLink,
          freeKakaoRoom1Link: draft.freeKakaoRoom1Link,
          freeKakaoRoom2Link: draft.freeKakaoRoom2Link,
          paidKakaoRoomLink: draft.paidKakaoRoomLink,
          communicationRoomLink: draft.communicationRoomLink,
          paymentLink: draft.paymentLink,
          inquiryLink: draft.inquiryLink,
          curriculumLink: draft.curriculumLink,
          preBlogLink1: draft.preBlogLink1,
          preBlogLink2: draft.preBlogLink2,
          freeGiftLink: draft.freeGiftLink,
          courseViewingLink: draft.courseViewingLink,
          options: draft.options,
          youtubeAppearances: draft.youtubeAppearances,
          liveVideos: draft.liveVideos,
        }}
      />
      <Button className="min-h-10" onClick={saveCourse} disabled={creatingDrive || saving || issuingQrField !== null}>
        {saving ? <Loader2 className="animate-spin" /> : <Save />}
        {saving ? "저장 중" : courseId ? "변경사항 저장" : "강의 만들기"}
      </Button>
      {courseId && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" className="min-h-10 bg-purple-700 text-white hover:bg-purple-800 aria-expanded:bg-purple-800 focus-visible:ring-purple-500/50">
              추가기능 메뉴<ChevronDown aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <CourseManagementMenu
            courseId={courseId}
            itemClassName="h-[45px] hover:bg-gray-200! hover:[--accent-foreground:var(--color-gray-900)] not-data-[variant=destructive]:hover:text-accent-foreground dark:hover:[--destructive:var(--color-red-700)]"
          />
        </DropdownMenu>
      )}
    </div>
  );

  return (
    <>
      {detailLayout && (
        <header className="sticky top-[calc(var(--spacing)*29+1px)] z-20 border-b bg-background shadow-sm lg:top-16">
          <div className="mx-auto flex max-w-[1900px] flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-3 lg:px-8">
            <div className="flex min-w-0 flex-1 basis-64 items-center">{detailLayout.heading}</div>
            <div className="max-sm:[&_button]:px-2 max-sm:[&_button]:text-xs">{actions}</div>
          </div>
        </header>
      )}
      <div className={detailLayout ? "mx-auto max-w-[1900px] space-y-6 px-5 pt-8 lg:px-8" : "space-y-6"}>
        {detailLayout ? detailLayout.notice : (
          <div className="flex flex-wrap items-end justify-between gap-4">
            {!courseId && <h1 className="text-3xl font-semibold tracking-tight">새 강의 만들기</h1>}
            {actions}
          </div>
        )}
      {loadError ? (
        <Alert variant="destructive">
          <AlertTitle>연결 항목을 모두 불러오지 못했습니다</AlertTitle>
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      ) : null}
      <ToastNotice message={error} tone="error" onDismiss={() => setError("")} />
      <ToastNotice message={notice} onDismiss={() => setNotice("")} />

      <Tabs
        value={activeTab}
        onValueChange={changeTab}
        className="gap-6"
      >
        {!courseId && <TabsList>
          <TabsTrigger value="information" className="h-10 min-w-0 px-2 md:min-w-28 md:px-5">
            정보
          </TabsTrigger>
          <TabsTrigger value="sales" className="h-10 min-w-0 px-2 md:min-w-28 md:px-5">
            판매 조건
          </TabsTrigger>
          <TabsTrigger value="students" className="hidden">
            기존 수강생명단
          </TabsTrigger>
          <TabsTrigger value="messages" className="hidden">
            단톡방문자
          </TabsTrigger>
        </TabsList>}

        <TabsContent value="information" className="mt-0 space-y-6">
          <div className="grid items-start gap-6 xl:grid-cols-2">
          <>
            <Card>
            <CardHeader>
              <CardTitle>배너 설정</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-5 md:grid-cols-2">
              <div className="grid gap-2 md:col-span-2">
                <Label htmlFor="course-banner">강의 배너 이미지</Label>
                <div className="grid gap-4 rounded-lg border bg-muted/20 p-4 lg:grid-cols-[minmax(0,32rem)_1fr] lg:items-center">
                  <div className="relative aspect-video overflow-hidden rounded-md border bg-muted">
                    {bannerPreviewUrl ? (
                      <Image
                        src={bannerPreviewUrl}
                        alt={`${draft.name || "강의"} 배너 미리보기`}
                        fill
                        unoptimized
                        sizes="(min-width: 1024px) 32rem, 100vw"
                        className="object-cover"
                      />
                    ) : (
                      <div className="flex size-full flex-col items-center justify-center gap-2 text-muted-foreground">
                        <ImagePlus className="size-8" />
                        <span className="text-sm">등록된 배너가 없습니다</span>
                      </div>
                    )}
                  </div>
                  <div className="space-y-4">
                    <div className="border-l-2 border-primary/50 pl-4">
                      <div className="flex items-center gap-2 text-sm font-semibold">
                        <ImagePlus className="size-4 text-muted-foreground" />
                        임시 배너 제작
                      </div>
                      <p className="mt-1 text-xs leading-5 text-muted-foreground">
                        현재 강의명, 강사명, 웨비나 날짜로 짙은 파란색 배경의
                        16:9 배너를 만듭니다.
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        className="mt-3"
                        disabled={creatingTemporaryBanner}
                        onClick={createTemporaryBanner}
                      >
                        {creatingTemporaryBanner ? (
                          <Loader2 className="animate-spin" />
                        ) : (
                          <ImagePlus />
                        )}
                        {creatingTemporaryBanner ? "제작 중..." : "임시 배너 제작"}
                      </Button>
                    </div>
                    <Input
                      ref={bannerInputRef}
                      id="course-banner"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="sr-only"
                      onChange={(event) => selectBanner(event.currentTarget.files?.[0])}
                    />
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => bannerInputRef.current?.click()}
                      >
                        <ImagePlus />
                        {bannerPreviewUrl ? "배너 교체" : "배너 선택"}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        className="text-destructive hover:text-destructive"
                        disabled={!bannerPreviewUrl}
                        onClick={removeBanner}
                      >
                        <Trash2 /> 배너 삭제
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {courseId && <div className="min-w-0 xl:col-span-2">{salesSections}</div>}

          <Card className={courseId ? "xl:col-start-2 xl:row-start-1" : undefined}>
            <CardHeader className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle>강의 기본 정보</CardTitle>
              {courseId && (courseMaterialsOpenableLink ? (
                <Button asChild variant="outline">
                  <a href={courseMaterialsOpenableLink} target="_blank" rel="noopener noreferrer"><ExternalLink />드라이브 열기</a>
                </Button>
              ) : (
                <Button type="button" variant="outline" onClick={createMaterialsDrive} disabled={creatingDrive || saving}>
                  {creatingDrive ? <Loader2 className="animate-spin" /> : <FolderPlus />}
                  {creatingDrive ? "드라이브 생성 중…" : "드라이브 생성"}
                </Button>
              ))}
            </CardHeader>
            <CardContent className="grid gap-5 md:grid-cols-2">
              <div className="grid gap-2 md:col-span-2">
                <Label htmlFor="course-name">강의명</Label>
                <Input
                  id="course-name"
                  className="h-10"
                  placeholder="예: AI 수익화 퍼널 실전 클래스"
                  maxLength={200}
                  value={draft.name}
                  onChange={(event) => updateField("name", event.target.value)}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="instructor-name">강사명</Label>
                <Input
                  id="instructor-name"
                  className="h-10"
                  maxLength={120}
                  value={draft.instructorName}
                  onChange={(event) =>
                    updateField("instructorName", event.target.value)
                  }
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="instructor-nickname">강사 닉네임</Label>
                <Input id="instructor-nickname" className="h-10" maxLength={120}
                  value={draft.instructorNickname}
                  onChange={(event) => updateField("instructorNickname", event.target.value)} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="course-cohort">기수</Label>
                <Input
                  id="course-cohort"
                  className="h-10"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={6}
                  value={draft.cohort}
                  onChange={(event) => updateField("cohort", event.target.value.replace(/\D/gu, ""))}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="free-webinar-date">무료 웨비나 날짜{webinarWeekday && ` (${webinarWeekday})`}</Label>
                <Input
                  id="free-webinar-date"
                  className="h-10"
                  type="date"
                  required
                  value={draft.freeWebinarAt}
                  onChange={(event) =>
                    updateField("freeWebinarAt", event.target.value)
                  }
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="free-webinar-time">무료 웨비나 시간</Label>
                <Select
                  value={draft.freeWebinarTime}
                  onValueChange={(freeWebinarTime) =>
                    setDraft((current) => ({ ...current, freeWebinarTime }))
                  }
                  required
                >
                  <SelectTrigger
                    id="free-webinar-time"
                    className="h-10 w-full"
                  >
                    <SelectValue placeholder="시간 선택" />
                  </SelectTrigger>
                  <SelectContent>
                    {WEBINAR_TIME_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="starts-at">개강일{startWeekday && ` (${startWeekday})`}</Label>
                <Input
                  key={`starts-at-${draft.freeWebinarAt}`}
                  id="starts-at"
                  className="h-10"
                  type="date"
                  required
                  min={nextKoreaDate(draft.freeWebinarAt) || undefined}
                  value={draft.startsAt}
                  onChange={(event) =>
                    updateField("startsAt", event.target.value)
                  }
                />
              </div>
              <div className="hidden">
                <Label htmlFor="course-materials-link">교안 링크</Label>
                <div className="flex gap-2">
                  <Input
                    id="course-materials-link"
                    className="h-10 min-w-0 flex-1"
                    type="url"
                    inputMode="url"
                    placeholder="https://"
                    maxLength={2_000}
                    value={draft.courseMaterialsLink}
                    onChange={(event) =>
                      updateField("courseMaterialsLink", event.target.value)
                    }
                  />
                  <Button
                    type="button"
                    variant="outline"
                    className="h-10"
                    disabled={!courseMaterialsOpenableLink}
                    asChild={Boolean(courseMaterialsOpenableLink)}
                  >
                    {courseMaterialsOpenableLink ? (
                      <a
                        href={courseMaterialsOpenableLink}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <ExternalLink />
                        바로 열기
                      </a>
                    ) : (
                      <span>
                        <ExternalLink />
                        바로 열기
                      </span>
                    )}
                  </Button>
                </div>
              </div>
              </CardContent>
            </Card>

            <Card className="hidden">
              <CardHeader>
                <CardTitle className="hidden">필수 작업 목록</CardTitle>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>제목</TableHead>
                      <TableHead className="w-[130px]">완료 여부</TableHead>
                      <TableHead className="w-[190px]">데드라인</TableHead>
                      <TableHead className="w-[170px]">남은 기간</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {draft.requiredTasks.map((task) => {
                      const progress = getDeadlineProgress(
                        task.dueDate,
                        task.completed,
                      );
                      return (
                      <TableRow key={task.key}>
                        <TableCell
                          className={
                            task.completed
                              ? "text-muted-foreground line-through"
                              : "font-medium"
                          }
                        >
                          {task.title}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <Checkbox
                              id={`required-task-${task.key}`}
                              className="size-5"
                              checked={task.completed}
                              onCheckedChange={(checked) =>
                                updateRequiredTask(task.key, {
                                  completed: checked === true,
                                })
                              }
                            />
                            <Label htmlFor={`required-task-${task.key}`}>
                              {task.completed ? "작업 완료" : "진행 중"}
                            </Label>
                          </div>
                        </TableCell>
                        <TableCell>
                          <p className="font-medium tabular-nums">
                            {formatDeadlineDate(task.dueDate)}
                          </p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            무료 웨비나 {TASK_DEADLINE_WEEKS[task.key]}주 전
                          </p>
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              progress.state === "overdue"
                                ? "destructive"
                                : progress.state === "complete"
                                  ? "secondary"
                                  : "outline"
                            }
                          >
                            {progress.label}
                          </Badge>
                        </TableCell>
                      </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </>
        </div>

        <Card>
          <CardHeader className="border-b">
            <CardTitle>홍보콘텐츠</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid gap-x-8 gap-y-5 lg:grid-cols-2">
              {PROMOTION_CONTENT_LINKS.map((item) => (
                <CourseLinkInput
                  key={item.field}
                  field={item.field}
                  label={item.label}
                  value={draft[item.field]}
                  onChange={updateField}
                  action={item.field === "freeGiftLink" && courseId ? <Button asChild variant="outline">
                    <Link href={`/services/course-operations/${courseId}/post-sales`}>세일즈 페이지 만들기</Link>
                  </Button> : undefined}
                />
              ))}
              {paymentGuideLink}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="border-b">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <CardTitle>링크 관리</CardTitle>
              <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
                <Button asChild variant="outline">
                  <a href="https://admin.systemnova.co.kr/" target="_blank" rel="noopener noreferrer">
                    <ExternalLink aria-hidden="true" />비즈업 어드민<span className="sr-only"> (새 탭에서 열기)</span>
                  </a>
                </Button>
                <Button asChild variant="outline">
                  <a href="https://bizup.im/" target="_blank" rel="noopener noreferrer">
                    <ExternalLink aria-hidden="true" />비즈업 단축링크<span className="sr-only"> (새 탭에서 열기)</span>
                  </a>
                </Button>
                <LinkCopyDialog paymentQr={draft.paymentLink} inquiryQr={draft.inquiryLink} freeGiftLink={draft.freeGiftLink} />
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-8">
            {(temporaryFreeChat || missingLinks.length > 0) && (
              <Alert variant="destructive" className="border-destructive/40 bg-destructive/5">
                <AlertTitle>필수 링크 확인</AlertTitle>
                <AlertDescription>
                  {missingLinks.length > 0 && <div>- 미입력 필수 링크: {missingLinks.map(({ label }) => label).join(", ")}</div>}
                  {temporaryFreeChat && <div>- 단톡방 주소가 임시 주소입니다. 광고 혹은 유튜브 라이브 전에 반드시 정식 단톡방 주소로 바꿔주세요.</div>}
                </AlertDescription>
              </Alert>
            )}
            {COURSE_LINK_GROUPS.map((group, index) => <section key={group.title} aria-labelledby={`course-links-heading-${index}`} className={index ? "border-t pt-6" : undefined}>
              <h3 id={`course-links-heading-${index}`} className="mb-5 font-semibold">{group.title}</h3>
              <div className="grid gap-x-8 gap-y-5 lg:grid-cols-2">
                {group.items.map((item) => (
                  <CourseLinkInput
                    key={item.field}
                    field={item.field}
                    label={item.label}
                    value={draft[item.field]}
                    onChange={updateField}
                    required={item.required}
                    disabled={isLinkDisabled(item.field) || (item.field === "courseMaterialsLink" && creatingDrive)}
                    action={item.field === "freeKakaoRoom1Link" ? (
                      <label className="inline-flex shrink-0 items-center gap-2 text-sm">
                        <Checkbox checked={temporaryFreeChat} disabled={issuingQrField !== null} onCheckedChange={(checked) => {
                          if (checked === true) previousFreeChatUrl.current = draft.freeKakaoRoom1Link || "";
                          updateField("freeKakaoRoom1Link", checked === true ? TEMPORARY_FREE_CHAT_URL : previousFreeChatUrl.current);
                        }} />
                        임시
                      </label>
                    ) : isShortLinkField(item.field) || isChatShortLinkField(item.field) ? (
                      <Button type="button" variant="outline" className="h-10 shrink-0"
                        disabled={saving || issuingQrField !== null || (isChatShortLinkField(item.field) &&
                          (temporaryFreeChat || !courseId || !getOpenableLink(draft[CHAT_SHORT_LINKS[item.field].sourceField])))}
                        onClick={() => void issueQr(item.field)}>
                        {issuingQrField === item.field ? "발급 중…" : "발급"}
                      </Button>
                    ) : undefined}
                  />
                ))}
              </div>

            {index === 2 && <div className="mt-6 border-t pt-6" aria-labelledby="custom-course-links-heading">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
                <h3 id="custom-course-links-heading" className="font-semibold">
                  추가 링크
                </h3>
                <Button
                  type="button"
                  variant="outline"
                  className="h-10 shrink-0"
                  disabled={draft.customLinks.length >= 30}
                  onClick={addCustomLink}
                >
                  <Plus />
                  링크 추가
                </Button>
              </div>
              {draft.customLinks.length ? (
                <div>
                  {draft.customLinks.map((link, index) => (
                    <CourseCustomLinkInput
                      key={index}
                      index={index}
                      name={link.name}
                      url={link.url}
                      onChange={updateCustomLink}
                      onDelete={deleteCustomLink}
                    />
                  ))}
                </div>
              ) : (
                <p className="py-5 text-sm text-muted-foreground">
                  필요한 경우 강의별 추가 링크를 등록할 수 있습니다.
                </p>
              )}
            </div>}
            </section>)}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="border-b">
            <CardTitle>유료수강생용 링크</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_10rem]">
              <CourseLinkInput field="paidKakaoRoomLink" label="유료수강생 단톡방 주소" value={draft.paidKakaoRoomLink} onChange={updateField} />
              <div className="grid gap-2">
                <Label htmlFor="paid-chat-entry-code">입장코드</Label>
                <Input id="paid-chat-entry-code" className="h-10" type="text" maxLength={6}
                  placeholder="4~6글자" value={draft.paidKakaoRoomEntryCode}
                  onChange={(event) => updateField("paidKakaoRoomEntryCode", event.target.value)} />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <CourseLinkInput field="paidChatQuestionFormLink" label="유료수강생 단톡방 질문폼 주소" value={draft.paidChatQuestionFormLink} onChange={updateField} />
              <CourseLinkInput field="paidChatQuestionResponsesLink" label="응답지 주소" value={draft.paidChatQuestionResponsesLink} onChange={updateField} />
            </div>
            {replayGuideLink}
          </CardContent>
        </Card>

        {courseId ? <CourseLandingUtms key={courseId} courseId={courseId} instructorName={draft.instructorName} /> : null}
        {courseId ? (
          <div className="grid overflow-hidden rounded-xl border bg-card sm:grid-cols-2 sm:divide-x">
            <Link
              href={`/services/instagram-management/${courseId}`}
              className="px-5 py-4 font-semibold underline-offset-4 transition-colors hover:bg-muted/50 hover:underline"
            >
              강사 인스타그램 관리
            </Link>
            <Link
              href={`/services/youtube-management/${courseId}`}
              className="border-t px-5 py-4 font-semibold underline-offset-4 transition-colors hover:bg-muted/50 hover:underline sm:border-t-0"
            >
              강사 출연 유튜브 관리
            </Link>
          </div>
        ) : null}

        {courseId ? (
          <CourseNotesCard
            courseId={courseId}
            currentUserId={currentUserId}
            currentUserEmail={currentUserEmail}
            initialNotes={initialNotes}
            loadError={notesLoadError}
          />
        ) : null}
        </TabsContent>

        {!courseId && <TabsContent value="sales" className="mt-0">{salesSections}</TabsContent>}

        <TabsContent value="information" className="mt-0">
          {sectionStatuses.videos !== "loaded" ? (
            <DeferredSectionState
              status={sectionStatuses.videos}
              error={sectionErrors.videos}
              onRetry={() => retrySection("videos")}
            />
          ) : (
          <div className="space-y-6">
        <Card className="min-w-0 overflow-hidden [&_[data-slot=card-description]]:hidden">
          <CardHeader>
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle>기존 라이브 영상 링크</CardTitle>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setDraft((current) => ({
                    ...current,
                    liveVideos: [
                      ...current.liveVideos,
                      { name: "", videoUrl: "", note: "" },
                    ],
                  }))
                }
              >
                <Plus />
                영상 추가
              </Button>
            </div>
            <CardDescription>
              이전 라이브 영상의 이름, 주소와 비고를 기록합니다.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {draft.liveVideos.length === 0 ? (
              <div className="rounded-xl border border-dashed py-10 text-center text-sm text-muted-foreground">
                아직 등록된 라이브 영상 링크가 없습니다.
              </div>
            ) : (
              <div className="min-w-0 overflow-hidden pb-1">
                <div className="min-w-0 space-y-2">
                  <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_72px_44px] items-center gap-2 px-1 text-xs font-medium text-muted-foreground">
                    <span>이름</span>
                    <span>주소</span>
                    <span>비고</span>
                    <span className="sr-only">링크 열기</span>
                    <span className="sr-only">삭제</span>
                  </div>
                  {draft.liveVideos.map((liveVideo, index) => {
                    const openableUrl = getOpenableLink(liveVideo.videoUrl);
                    return (
                      <div
                        key={`live-video-${index}`}
                        className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_72px_44px] items-center gap-2 [&>*]:min-w-0"
                      >
                        <Input
                          id={`live-video-name-${index}`}
                          className="h-10"
                          aria-label={`${index + 1}번 라이브 영상 이름`}
                          placeholder="영상 이름"
                          maxLength={200}
                          value={liveVideo.name}
                          onChange={(event) =>
                            updateLiveVideo(index, { name: event.target.value })
                          }
                        />
                        <Input
                          id={`live-video-url-${index}`}
                          className="h-10"
                          aria-label={`${index + 1}번 라이브 영상 주소`}
                          type="url"
                          inputMode="url"
                          placeholder="https://"
                          maxLength={2_000}
                          value={liveVideo.videoUrl}
                          onChange={(event) =>
                            updateLiveVideo(index, { videoUrl: event.target.value })
                          }
                        />
                        <Input
                          id={`live-video-note-${index}`}
                          className="h-10"
                          aria-label={`${index + 1}번 라이브 영상 비고`}
                          placeholder="비고"
                          maxLength={500}
                          value={liveVideo.note}
                          onChange={(event) =>
                            updateLiveVideo(index, { note: event.target.value })
                          }
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={!openableUrl}
                          asChild={Boolean(openableUrl)}
                        >
                          {openableUrl ? (
                            <a
                              href={openableUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              <ExternalLink />
                              열기
                            </a>
                          ) : (
                            <span>열기</span>
                          )}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="text-destructive hover:text-destructive"
                          aria-label={`${index + 1}번 라이브 영상 삭제`}
                          onClick={() =>
                            setDraft((current) => ({
                              ...current,
                              liveVideos: current.liveVideos.filter(
                                (_, itemIndex) => itemIndex !== index,
                              ),
                            }))
                          }
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
          </div>
          )}
        </TabsContent>

        <TabsContent value="students" className="mt-0">
          {sectionStatuses.students !== "loaded" ? (
            <DeferredSectionState
              status={sectionStatuses.students}
              error={sectionErrors.students}
              onRetry={() => retrySection("students")}
            />
          ) : (
          <CourseRosterSections
            courseId={courseId}
            rosterJobs={loadedRosterJobs}
            selectedRosterIds={draft.rosterJobIds}
            onRosterIdsChange={(rosterJobIds) =>
              setDraft((current) => ({ ...current, rosterJobIds }))
            }
            addressBooks={loadedAddressBooks}
            paidStudentPreview={loadedPaidStudentPreview}
            paidRosterAnalysis={loadedPaidRosterAnalysis}
            freeStudentPreview={loadedFreeStudentPreview}
            freeAddressBookId={draft.freeAddressBookId}
            onFreeAddressBookChange={(freeAddressBookId) =>
              setDraft((current) => ({ ...current, freeAddressBookId }))
            }
          />
          )}
        </TabsContent>

        <TabsContent value="messages" className="mt-0 space-y-6">
          {sectionStatuses.messages !== "loaded" ? (
            <DeferredSectionState
              status={sectionStatuses.messages}
              error={sectionErrors.messages}
              onRetry={() => retrySection("messages")}
            />
          ) : (
            <>
            <Card className="border-primary/30">
              <CardHeader>
                <div className="flex items-center gap-3">
                  <span className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
                    <MessageSquareText className="size-5" />
                  </span>
                  <div>
                    <CardTitle>웨비나 문자 목록 서비스 연결</CardTitle>
                    <CardDescription className="mt-1">
                      이 강의에서 사용할 문자 30개 프로젝트를 선택하거나 연결을
                      해제합니다.
                    </CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                {loadedMessageProjects.length === 0 ? (
                  <div className="rounded-xl border border-dashed p-5 text-center text-sm text-muted-foreground">
                    연결 가능한 문자 제작 프로젝트가 없습니다.
                    <Button variant="link" asChild className="ml-1">
                      <Link href="/services/message-studio">
                        문자 프로젝트 만들기
                      </Link>
                    </Button>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
                    <div className="grid min-w-0 flex-1 gap-2">
                      <Label htmlFor="message-project-select">문자 목록</Label>
                      <Select
                        value={draft.messageProjectIds[0] ?? ""}
                        onValueChange={(messageProjectId) =>
                          void selectMessageProject(messageProjectId)
                        }
                      >
                        <SelectTrigger id="message-project-select" className="w-full">
                          <SelectValue placeholder="연결할 문자 목록을 선택하세요" />
                        </SelectTrigger>
                        <SelectContent>
                          {loadedMessageProjects.map((project) => {
                            const generatedCount =
                              project.generated_count ??
                              project.message_studio_resources.filter((resource) =>
                                resource.generated_text.trim(),
                              ).length;
                            return (
                              <SelectItem key={project.id} value={project.id}>
                                {project.course_name} ·{" "}
                                {project.instructor_name || "강사 미입력"} ·{" "}
                                {generatedCount}/30 생성
                              </SelectItem>
                            );
                          })}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        disabled={!selectedMessageProject}
                        onClick={() =>
                          setDraft((current) => ({
                            ...current,
                            messageProjectIds: [],
                          }))
                        }
                      >
                        선택 해제
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={!selectedMessageProject}
                        asChild={Boolean(selectedMessageProject)}
                      >
                        {selectedMessageProject ? (
                          <Link
                            href={`/services/message-studio/${selectedMessageProject.id}`}
                          >
                            <ExternalLink />
                            목록 열기 ({selectedMessageGeneratedCount}/30)
                          </Link>
                        ) : (
                          <span>
                            <ExternalLink />
                            목록 열기
                          </span>
                        )}
                      </Button>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <CardTitle>연결된 문자 내용</CardTitle>
                    <CardDescription className="mt-1">
                      선택한 웨비나 문자 목록에 생성된 문구를 번호 순서대로 보여줍니다.
                    </CardDescription>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {selectedMessageProject ? (
                      <Badge variant="secondary">
                        {selectedMessageResources.length}/30개
                      </Badge>
                    ) : null}
                    {selectedMessageProject &&
                    selectedMessageResources.length > 0 ? (
                      <Button variant="outline" size="sm" asChild>
                        <a
                          href={`/api/message-studio/projects/${selectedMessageProject.id}/export`}
                        >
                          <Download />
                          전체 엑셀 다운로드
                        </a>
                      </Button>
                    ) : (
                      <Button variant="outline" size="sm" disabled>
                        <Download />
                        전체 엑셀 다운로드
                      </Button>
                    )}
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                {messageContentLoadingId === selectedMessageProject?.id ? (
                  <div className="flex min-h-36 items-center justify-center gap-2 rounded-xl border border-dashed text-sm text-muted-foreground">
                    <Loader2 className="animate-spin" />
                    문자 내용을 불러오는 중입니다.
                  </div>
                ) : !selectedMessageProject ? (
                  <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
                    먼저 상단에서 문자 목록을 연결해 주세요.
                  </div>
                ) : selectedMessageResources.length === 0 ? (
                  <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
                    연결된 목록에 생성된 문자가 없습니다.
                  </div>
                ) : (
                  <div className="grid gap-3 xl:grid-cols-2">
                    {selectedMessageResources.map((resource) => (
                      <article
                        key={`${selectedMessageProject.id}-${resource.position}`}
                        className="rounded-xl border bg-muted/20 p-4"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <Badge variant="outline">
                            {resource.position}번
                          </Badge>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label={`${resource.position}번 문자 복사`}
                            onClick={() =>
                              void copyMessage(
                                resource.position,
                                resource.generated_text,
                              )
                            }
                          >
                            {copiedMessagePosition === resource.position ? (
                              <Check />
                            ) : (
                              <Copy />
                            )}
                            {copiedMessagePosition === resource.position
                              ? "복사됨"
                              : "복사"}
                          </Button>
                        </div>
                        <p className="mt-3 whitespace-pre-wrap break-words leading-6">
                          {resource.generated_text}
                        </p>
                      </article>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
            </>
          )}
        </TabsContent>

      </Tabs>

      <div className="flex justify-end border-t pt-6">
        <Button className="min-h-10" onClick={saveCourse} disabled={creatingDrive || saving || issuingQrField !== null}>
          {saving ? <Loader2 className="animate-spin" /> : <Save />}
          {saving ? "저장 중" : courseId ? "강의 정보 저장" : "강의 만들기"}
        </Button>
      </div>
      </div>
    </>
  );
}
