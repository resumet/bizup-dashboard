"use client";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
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
import { CourseExtraMenu } from "@/components/course-operations/course-extra-menu";
import { LinkCopyDialog } from "@/components/course-operations/link-copy-dialog";
import { CourseLinkTable, CourseLinkTableRow, type CourseLinkAddress } from "./course-link-table";
import { CourseLinkFunctions } from "./course-link-functions";
import { CourseSwitchableLinkSection, type SwitchDestinations } from "./course-switchable-link-section";
import { paymentGuideAddress, type PaymentGuideLink } from "@/components/post-sales/course-payment-guide-link";
import { isTemporaryFreeChatUrl, TEMPORARY_FREE_CHAT_URL } from "@/lib/course-operations/course-page-links";
import {
  COURSE_LINK_TABLE_ROWS, MORE_LINK_TABLE_ROWS, OTHER_LINKS_GROUP, type CourseLinkTableField,
  type CourseLinkTableRow as LinkRowDefinition,
} from "@/lib/course-operations/course-link-table-rows";
import { openableQuickLink as getOpenableLink } from "@/lib/course-operations/quick-links";
import { ISSUABLE_COURSE_LINKS, isChatShortLinkField, isIssuableCourseLinkField } from "@/lib/short-links/types";
import { useCourseShortLinkIssuer } from "./use-course-short-link-issuer";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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
import {
  courseBannerUrl,
  validateCourseBannerFile,
} from "@/lib/course-operations/banner";
import { createTemporaryCourseBannerFile } from "@/lib/course-operations/temporary-banner";
import { CourseOptionsEditor } from "./course-options-editor";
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

type CourseLinkFieldKey =
  | "paidKakaoRoomLink"
  | "paidChatQuestionFormLink"
  | "paidChatQuestionResponsesLink"
  | "replayGuideShortLink";

const requiredLinkFields = [...COURSE_LINK_TABLE_ROWS, ...MORE_LINK_TABLE_ROWS, ...OTHER_LINKS_GROUP.rows]
  .flatMap(({ base, short }) => short ? [base, short] : [base])
  .filter((field): field is CourseLinkTableField => field.required === true);

function CourseLinkInput({
  field,
  label,
  value,
  onChange,
}: {
  field: CourseLinkFieldKey;
  label: string;
  value: string;
  onChange: (field: CourseLinkFieldKey, value: string) => void;
}) {
  const openableLink = getOpenableLink(value);
  const inputId = `course-link-${field}`;
  return (
    <div className="grid min-w-0 gap-2">
      <Label htmlFor={inputId}>{label}</Label>
      <div className="flex min-w-0 gap-2">
        <Input
          id={inputId}
          className="h-10 min-w-0 flex-1"
          type="url"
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
  loadError,
  deferDetailSections = false,
  initialLoadedSections = [],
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
  loadError?: string;
  deferDetailSections?: boolean;
  /** Deferred sections whose data the server already placed in initialDraft. */
  initialLoadedSections?: DeferredCourseEditorTab[];
  replayGuideLink?: React.ReactNode;
  paymentGuideLink?: PaymentGuideLink;
  detailLayout?: { heading: React.ReactNode; notice: React.ReactNode; paidRosterSummary: React.ReactNode };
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
  const savedSwitchDestinations = useRef<SwitchDestinations>({
    chat: initialDraft.freeKakaoRoom1Link, youtube: initialDraft.courseViewingLink, zoom: initialDraft.encoreZoomUrl ?? "",
  });
  const savedChatShortUrl = useRef(initialDraft.freeKakaoRoom1ShortLink);
  const [switchVersion, setSwitchVersion] = useState(0);
  const [switchBusy, setSwitchBusy] = useState(false);
  const acceptSwitchDestinations = useCallback((next: SwitchDestinations, submitted: Partial<SwitchDestinations> = {}) => {
    const previous = savedSwitchDestinations.current;
    savedSwitchDestinations.current = next;
    setDraft(current => {
      const merge = (slot: keyof SwitchDestinations, value: string) =>
        value === previous[slot] || value === submitted[slot] ? next[slot] : value;
      return {
        ...current,
        freeKakaoRoom1Link: merge("chat", current.freeKakaoRoom1Link),
        courseViewingLink: merge("youtube", current.courseViewingLink),
        encoreZoomUrl: merge("zoom", current.encoreZoomUrl ?? ""),
      };
    });
  }, []);
  function acceptIssuedChatLink(shortUrl: string) {
    savedChatShortUrl.current = shortUrl;
    setDraft(current => ({ ...current, freeKakaoRoom1ShortLink: shortUrl }));
    setSwitchVersion(value => value + 1);
  }
  const savedGoogleLanding = useRef({
    googleLandingPageLink: initialDraft.googleLandingPageLink,
    googleLandingPageQrLink: initialDraft.googleLandingPageQrLink,
  });
  const { issueQr, issuingQrField, issuingQrRef, review, selectExistingLink, confirmReview, cancelReview } = useCourseShortLinkIssuer(
    { courseId, draft, paymentGuideLink },
    (field, shortUrl) => {
      if (field === "freeKakaoRoom1ShortLink") acceptIssuedChatLink(shortUrl);
      else setDraft(current => ({ ...current, [field]: shortUrl }));
    },
  );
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
  >(() => {
    const status = (section: DeferredCourseEditorTab): SectionLoadStatus =>
      !deferDetailSections || initialLoadedSections.includes(section) ? "loaded" : "idle";
    return {
      sales: status("sales"),
      students: status("students"),
      messages: status("messages"),
      videos: status("videos"),
    };
  });
  const [sectionErrors, setSectionErrors] = useState<
    Partial<Record<DeferredCourseEditorTab, string>>
  >({});
  const loadingSectionsRef = useRef(new Set<DeferredCourseEditorTab>());
  const bannerInputRef = useRef<HTMLInputElement>(null);
  const previousFreeChatUrl = useRef("");
  const temporaryFreeChat = isTemporaryFreeChatUrl(draft.freeKakaoRoom1Link);
  function isLinkDisabled(field: CourseLinkTableField["field"]) {
    return temporaryFreeChat && (field === "freeKakaoRoom2Link" || isChatShortLinkField(field));
  }
  const missingLinks = requiredLinkFields.filter(({ field }) => !isLinkDisabled(field) && !draft[field]?.trim());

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
    if (nextTab !== "information") {
      void loadDetailSection(nextTab);
    }
  }

  useEffect(() => {
    if (activeTab === "information") {
      if (courseId) void loadDetailSection("sales");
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

  function linkAddress({ field, required }: CourseLinkTableField, issuing: boolean): CourseLinkAddress {
    const id = `course-link-${field}`;
    if (field === "freeGiftLink") return { id, value: draft.freeGiftLink };
    return {
      id,
      value: draft[field],
      required,
      disabled: isLinkDisabled(field) || issuing ||
        (switchBusy && (field === "freeKakaoRoom1Link" || field === "freeKakaoRoom1ShortLink" || field === "courseViewingLink")),
      onChange: (value) => updateField(field, value),
    };
  }

  function renderLinkRow({ base, short, parentLabel }: LinkRowDefinition) {
    const target = short?.field;
    const issuing = issuingQrField === target;
    let basic: CourseLinkAddress;
    if (base.field === "paymentGuideLink") {
      if (!paymentGuideLink) return null;
      basic = paymentGuideAddress(paymentGuideLink);
    } else {
      basic = linkAddress(base, issuing);
    }
    const destination = basic.openDisabled ? "" : getOpenableLink(basic.value);

    let rowAction: React.ReactNode;
    if (base.field === "freeKakaoRoom1Link") {
      rowAction = (
        <a href="https://developers.kakao.com/tool/debugger/sharing" target="_blank" rel="noopener noreferrer">
          <ExternalLink aria-hidden="true" />캐시 삭제<span className="sr-only"> (새 탭에서 열기)</span>
        </a>
      );
    } else if (base.field === "freeGiftLink" && courseId) {
      rowAction = (
        <Link href={`/services/course-operations/${courseId}/post-sales`}>
          <Plus aria-hidden="true" />세일즈 페이지 만들기
        </Link>
      );
    }

    return (
      <CourseLinkTableRow
        key={base.field}
        label={base.label}
        parentLabel={parentLabel}
        basic={basic}
        short={short && linkAddress(short, issuing)}
        functions={rowAction && (
          <CourseLinkFunctions label={base.label}>
            <Button asChild variant="outline" className="justify-start">{rowAction}</Button>
          </CourseLinkFunctions>
        )}
        issue={target && isIssuableCourseLinkField(target) ? {
          onClick: () => void issueQr(target, destination),
          disabled: !courseId || saving || switchBusy || issuingQrField !== null || isLinkDisabled(target)
            || Boolean(draft[target].trim()) || !destination,
          pending: issuing,
        } : undefined}
        nameAction={base.field === "freeKakaoRoom1Link" && (
          <label className="inline-flex w-fit items-center gap-2 text-sm font-normal">
            <Checkbox checked={temporaryFreeChat} disabled={switchBusy || issuingQrField !== null} onCheckedChange={(checked) => {
              if (checked === true) previousFreeChatUrl.current = draft.freeKakaoRoom1Link || "";
              updateField("freeKakaoRoom1Link", checked === true ? TEMPORARY_FREE_CHAT_URL : previousFreeChatUrl.current);
            }} />
            임시
          </label>
        )}
      />
    );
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

  async function saveCourse() {
    if (issuingQrRef.current || switchBusy) return;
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
      const { googleLandingPageLink, googleLandingPageQrLink } = draft;
      const saved = savedGoogleLanding.current;
      const payload = {
        ...draft,
        freeKakaoRoom1Link: !courseId || draft.freeKakaoRoom1Link !== savedSwitchDestinations.current.chat ? draft.freeKakaoRoom1Link : undefined,
        freeKakaoRoom1ShortLink: !courseId || draft.freeKakaoRoom1ShortLink !== savedChatShortUrl.current ? draft.freeKakaoRoom1ShortLink : undefined,
        courseViewingLink: !courseId || draft.courseViewingLink !== savedSwitchDestinations.current.youtube ? draft.courseViewingLink : undefined,
        encoreZoomUrl: !courseId || draft.encoreZoomUrl !== savedSwitchDestinations.current.zoom ? draft.encoreZoomUrl : undefined,
        googleLandingPageLink: !courseId || saved.googleLandingPageLink !== googleLandingPageLink
          ? googleLandingPageLink : undefined,
        googleLandingPageQrLink: !courseId || saved.googleLandingPageQrLink !== googleLandingPageQrLink
          ? googleLandingPageQrLink : undefined,
        freeGiftLink: undefined,
        liveVideos: undefined,
        ...(sourceScheduleDraftId ? { sourceScheduleDraftId } : {}),
        freeWebinarAt: koreaDateTimeToIso(
          draft.freeWebinarAt,
          draft.freeWebinarTime,
        ),
        startsAt: koreaDateToIso(draft.startsAt),
        options: courseId ? undefined : draft.options.map((option) => ({
          ...option,
          listPrice: option.listPrice.replace(/\D/gu, ""),
          salePrice: option.salePrice.replace(/\D/gu, ""),
        })),
        loadedDetailSections: {
          sales: sectionStatuses.sales === "loaded",
          videos: false,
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
      if (body.youtubeSyncWarning) {
        toast(body.youtubeSyncWarning, { tone: "error" });
      } else {
        toast(courseId ? "강의 정보와 연결 항목을 저장했습니다." : "강의를 만들었습니다.");
      }
      if (!courseId) {
        router.push(`/services/course-operations/${body.id}`);
        return;
      }
      savedGoogleLanding.current = { googleLandingPageLink, googleLandingPageQrLink };
      acceptSwitchDestinations({
        chat: body.freeKakaoRoom1Link, youtube: body.courseViewingLink, zoom: body.encoreZoomUrl,
      }, { chat: draft.freeKakaoRoom1Link, youtube: draft.courseViewingLink, zoom: draft.encoreZoomUrl });
      savedChatShortUrl.current = body.freeKakaoRoom1ShortLink;
      setDraft(current => current.freeKakaoRoom1ShortLink === draft.freeKakaoRoom1ShortLink
        ? { ...current, freeKakaoRoom1ShortLink: body.freeKakaoRoom1ShortLink } : current);
      setSwitchVersion(value => value + 1);
      if (bannerSelection) {
        setSavedBannerUrl(courseBannerUrl(courseId, new Date().toISOString()));
      } else if (bannerRemoved) {
        setSavedBannerUrl("");
      }
      setBannerSelection(null);
      setBannerRemoved(false);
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
  const salesSections = sectionStatuses.sales === "loaded" ? (
    <div className="min-w-0 space-y-6">
      {salesEventsCard}
      {!courseId && <CourseOptionsEditor options={draft.options} onChange={options => setDraft(current => ({ ...current, options }))} />}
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
      <Button className="min-h-10" onClick={saveCourse} disabled={saving || switchBusy || issuingQrField !== null}>
        {saving ? <Loader2 className="animate-spin" /> : <Save />}
        {saving ? "저장 중" : courseId ? "변경사항 저장" : "강의 만들기"}
      </Button>
      {courseId && <CourseExtraMenu courseId={courseId} />}
    </div>
  );

  return (
    <>
      {review && (
        <Dialog open onOpenChange={open => { if (!open) cancelReview(); }}>
          <DialogContent showCloseButton={issuingQrField === null} className="flex max-h-[90dvh] flex-col sm:max-w-lg">
            <DialogHeader className="shrink-0 pr-7">
              <DialogTitle>같은 목적지의 짧은 주소가 있습니다</DialogTitle>
              <DialogDescription className="sr-only">사용할 기존 주소를 선택하거나 새로 발급할 수 있습니다.</DialogDescription>
            </DialogHeader>
            <div className="min-h-0 space-y-4 overflow-y-auto p-1">
              <dl className="grid min-w-0 gap-2 text-sm">
                <div><dt className="text-muted-foreground">링크 항목</dt><dd>{ISSUABLE_COURSE_LINKS[review.request.field].sourceLabel}</dd></div>
                <div><dt className="text-muted-foreground">목적지 주소</dt><dd className="break-all">{review.request.destination_url}</dd></div>
              </dl>
              <section aria-labelledby="existing-short-links" className="space-y-2">
                {review.notice && <p role="status" className="text-sm">{review.notice}</p>}
                <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                  <h3 id="existing-short-links" className="font-semibold">기존 짧은 주소</h3>
                  {review.existingCount !== null && (
                    <span className="text-xs text-muted-foreground">
                      총 {review.existingCount.toLocaleString("ko-KR")}개
                      {review.existingLinks.length > 0 && review.existingCount > review.existingLinks.length
                        && ` 중 ${review.existingLinks.length.toLocaleString("ko-KR")}개 표시`}
                    </span>
                  )}
                </div>
                {review.existingLinks.length ? (
                  <ul className="space-y-2">
                    {review.existingLinks.map(link => (
                      <li key={link.shortUrl}>
                        <Button
                          type="button"
                          variant="outline"
                          className="h-auto w-full justify-between gap-3 whitespace-normal py-2.5 text-left disabled:opacity-75"
                          disabled={issuingQrField !== null || link.status !== "active"}
                          onClick={() => selectExistingLink(link.shortUrl)}
                        >
                          <span className="min-w-0">
                            <span className="block break-words font-medium">{link.name}</span>
                            <span className="block break-all">{link.shortUrl}</span>
                            <span className="block break-words text-xs text-muted-foreground">{link.courseName ?? "공용 링크"}</span>
                          </span>
                          <span className="shrink-0 text-xs">{link.status === "active" ? "사용" : "비활성"}</span>
                        </Button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">표시할 기존 주소가 없습니다. BZUP Link API 키의 링크 조회 권한(links:read)을 확인해 주세요.</p>
                )}
              </section>
            </div>
            <DialogFooter className="shrink-0">
              <Button type="button" variant="outline" disabled={issuingQrField !== null} onClick={cancelReview}>취소</Button>
              <Button type="button" variant={review.existingLinks.some(link => link.status === "active") ? "outline" : "default"} disabled={issuingQrField !== null} onClick={confirmReview}>{issuingQrField ? "발급 중" : "새로 발급"}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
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
        className="@container/editor gap-6"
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

        <TabsContent
          value="information"
          className="mt-0 grid min-w-0 grid-cols-1 items-start gap-6 @min-[896px]/editor:grid-cols-[clamp(424px,34%,32rem)_minmax(0,1fr)]"
        >
          <div className="grid min-w-0 gap-6">
            <Card>
              <CardHeader>
                <CardTitle>배너 설정</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="relative aspect-video w-full max-w-[400px] overflow-hidden rounded-md bg-muted">
                  {bannerPreviewUrl ? (
                    <Image
                      src={bannerPreviewUrl}
                      alt={`${draft.name || "강의"} 배너 미리보기`}
                      fill
                      unoptimized
                      sizes="(max-width: 400px) 100vw, 400px"
                      className="object-cover"
                    />
                  ) : (
                    <div className="flex size-full flex-col items-center justify-center gap-2 text-muted-foreground">
                      <ImagePlus className="size-8" />
                      <span className="text-sm">등록된 배너가 없습니다</span>
                    </div>
                  )}
                </div>
                <input
                  ref={bannerInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  aria-label="강의 배너 파일 선택"
                  hidden
                  onChange={(event) => selectBanner(event.currentTarget.files?.[0])}
                />
                <div role="group" aria-label="배너 작업" className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" variant="outline" disabled={creatingTemporaryBanner} onClick={createTemporaryBanner}>
                    {creatingTemporaryBanner ? <Loader2 className="animate-spin" /> : <ImagePlus />}
                    임시
                  </Button>
                  <Button type="button" size="sm" variant="outline" disabled={creatingTemporaryBanner} onClick={() => bannerInputRef.current?.click()}>
                    <ImagePlus /> 교체
                  </Button>
                  <Button type="button" size="sm" variant="ghost" className="text-destructive hover:text-destructive" disabled={!bannerPreviewUrl || creatingTemporaryBanner} onClick={removeBanner}>
                    <Trash2 /> 삭제
                  </Button>
                </div>
              </CardContent>
            </Card>

            <div className="@container grid min-w-0 gap-4">
              <Card className="@container min-w-0">
                <CardHeader>
                  <CardTitle>강의 기본 정보</CardTitle>
                </CardHeader>
                <CardContent className="grid items-end gap-x-2 gap-y-5 @min-[416px]:grid-cols-3 @lg:gap-x-5">
                  <div className="col-span-full grid gap-2">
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
                  <div className="grid min-w-0 grid-cols-1 gap-2">
                    <Label htmlFor="free-webinar-date">무료 웨비나 날짜{webinarWeekday && ` (${webinarWeekday})`}</Label>
                    <Input
                      id="free-webinar-date"
                      className="h-10 px-2 @lg:px-3"
                      type="date"
                      required
                      value={draft.freeWebinarAt}
                      onChange={(event) =>
                        updateField("freeWebinarAt", event.target.value)
                      }
                    />
                  </div>
                  <div className="grid min-w-0 grid-cols-1 gap-2">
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
                        className="h-10 w-full min-w-0 gap-1 px-2 @lg:gap-2 @lg:px-3"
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
                  <div className="grid min-w-0 grid-cols-1 gap-2">
                    <Label htmlFor="starts-at">개강일{startWeekday && ` (${startWeekday})`}</Label>
                    <Input
                      key={`starts-at-${draft.freeWebinarAt}`}
                      id="starts-at"
                      className="h-10 px-2 @lg:px-3"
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
              {detailLayout?.paidRosterSummary}
            </div>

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
            {courseId && salesSections}
          </div>

          <div className="@container/links min-w-0 space-y-6">
            <CourseSwitchableLinkSection
              key={courseId ?? "new"}
              courseId={courseId}
              values={{ chat: draft.freeKakaoRoom1Link, youtube: draft.courseViewingLink, zoom: draft.encoreZoomUrl ?? "" }}
              onChange={(slot, value) => updateField(
                slot === "chat" ? "freeKakaoRoom1Link" : slot === "youtube" ? "courseViewingLink" : "encoreZoomUrl", value,
              )}
              disabled={saving || issuingQrField !== null}
              refreshVersion={switchVersion}
              onStored={acceptSwitchDestinations}
              onIssued={acceptIssuedChatLink}
              onBusyChange={setSwitchBusy}
            />
            <Card id="course-links" className="scroll-mt-44">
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
                    <LinkCopyDialog paymentQr={draft.paymentLink} inquiryQr={draft.inquiryLink}
                      freeGiftLink={draft.freeGiftLink} freeGiftShortLink={draft.freeGiftShortLink}
                      paymentGuideLink={paymentGuideLink?.url ?? ""} paymentGuideShortLink={draft.paymentGuideShortLink} />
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
                <CourseLinkTable label="링크 관리">
                  <TableBody className="[&>tr:nth-child(even_of_[data-link-row])]:bg-muted">
                    {COURSE_LINK_TABLE_ROWS.map(renderLinkRow)}
                  </TableBody>
                </CourseLinkTable>
                <details className="group/chat-links">
                  <summary className="flex cursor-pointer list-none items-center gap-2 font-medium [&::-webkit-details-marker]:hidden">
                    더보기
                    <ChevronDown aria-hidden="true" className="size-4 transition-transform group-open/chat-links:rotate-180" />
                  </summary>
                  <div className="mt-3">
                    <CourseLinkTable label="링크 관리 더보기">
                      <TableBody className="[&>tr:nth-child(even_of_[data-link-row])]:bg-muted">
                        {MORE_LINK_TABLE_ROWS.map(renderLinkRow)}
                      </TableBody>
                    </CourseLinkTable>
                  </div>
                </details>
              </CardContent>
            </Card>

            <Card role="region" aria-labelledby="other-links-title">
              <CardHeader className="flex items-center justify-between gap-2 border-b">
                <CardTitle id="other-links-title" role="heading" aria-level={2}>{OTHER_LINKS_GROUP.title}</CardTitle>
                <Button type="button" variant="outline" size="icon-sm" aria-label="링크 추가" title="링크 추가"
                  disabled={draft.customLinks.length >= 30} onClick={addCustomLink}>
                  <Plus aria-hidden="true" />
                </Button>
              </CardHeader>
              <CardContent>
                <CourseLinkTable label={OTHER_LINKS_GROUP.title}>
                  <TableBody className="[&>tr:nth-child(even_of_[data-link-row])]:bg-muted">
                    {OTHER_LINKS_GROUP.rows.map(renderLinkRow)}
                    <TableRow className="bg-muted/30">
                      <TableCell colSpan={9}>
                        <h3 className="font-semibold">추가 링크</h3>
                      </TableCell>
                    </TableRow>
                    {draft.customLinks.map((link, index) => {
                      const label = link.name || `추가 링크 ${index + 1}`;
                      return (
                        <CourseLinkTableRow
                          key={index}
                          label={label}
                          nameContent={(
                            <div className="flex items-center gap-1">
                              <Input
                                id={`custom-link-name-${index}`} aria-label={`추가 링크 ${index + 1} 이름`}
                                placeholder="링크 이름" maxLength={100} value={link.name}
                                onChange={(event) => updateCustomLink(index, { name: event.target.value })}
                              />
                              <Button type="button" variant="ghost" size="icon" className="shrink-0 text-destructive"
                                aria-label={`${label} 삭제`} title={`${label} 삭제`} onClick={() => deleteCustomLink(index)}>
                                <Trash2 aria-hidden="true" />
                              </Button>
                            </div>
                          )}
                          basic={{
                            id: `custom-link-url-${index}`, value: link.url,
                            onChange: (url) => updateCustomLink(index, { url }),
                          }}
                        />
                      );
                    })}
                    {!draft.customLinks.length && (
                      <TableRow><TableCell colSpan={9} className="text-muted-foreground">등록된 추가 링크가 없습니다.</TableCell></TableRow>
                    )}
                  </TableBody>
                </CourseLinkTable>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="border-b">
                <CardTitle>유료수강생용 링크</CardTitle>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="grid gap-4 @min-[32rem]/links:grid-cols-[minmax(0,1fr)_10rem]">
                  <CourseLinkInput field="paidKakaoRoomLink" label="유료수강생 단톡방 주소" value={draft.paidKakaoRoomLink} onChange={updateField} />
                  <div className="grid gap-2">
                    <Label htmlFor="paid-chat-entry-code">입장코드</Label>
                    <Input id="paid-chat-entry-code" className="h-10" type="text" maxLength={6}
                      placeholder="4~6글자" value={draft.paidKakaoRoomEntryCode}
                      onChange={(event) => updateField("paidKakaoRoomEntryCode", event.target.value)} />
                  </div>
                </div>
                <div className="grid gap-4 @min-[32rem]/links:grid-cols-2">
                  <CourseLinkInput field="paidChatQuestionFormLink" label="유료수강생 단톡방 질문폼 주소" value={draft.paidChatQuestionFormLink} onChange={updateField} />
                  <CourseLinkInput field="paidChatQuestionResponsesLink" label="응답지 주소" value={draft.paidChatQuestionResponsesLink} onChange={updateField} />
                </div>
                {replayGuideLink && <div className="grid gap-4 @min-[40rem]/links:grid-cols-2">
                  {replayGuideLink}
                  <CourseLinkInput field="replayGuideShortLink" label="다시보기 안내문 짧은 주소" value={draft.replayGuideShortLink} onChange={updateField} />
                </div>}
              </CardContent>
            </Card>

            {courseId ? <CourseLandingUtms key={courseId} courseId={courseId} instructorName={draft.instructorName} /> : null}
          </div>

          {courseId ? (
            <div className="col-span-full min-w-0">
              <CourseNotesCard
                key={courseId}
                courseId={courseId}
                currentUserId={currentUserId}
                currentUserEmail={currentUserEmail}
              />
            </div>
          ) : null}
        </TabsContent>

        {!courseId && <TabsContent value="sales" className="mt-0">{salesSections}</TabsContent>}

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
                                {generatedCount.toLocaleString("ko-KR")}/30 생성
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
                            목록 열기 ({selectedMessageGeneratedCount.toLocaleString("ko-KR")}/30)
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
                        {selectedMessageResources.length.toLocaleString("ko-KR")}/30개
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

      {!courseId && (
        <div className="flex justify-end border-t pt-6">
          <Button className="min-h-10" onClick={saveCourse} disabled={saving || switchBusy || issuingQrField !== null}>
            {saving ? <Loader2 className="animate-spin" /> : <Save />}
            {saving ? "저장 중" : "강의 만들기"}
          </Button>
        </div>
      )}
      </div>
    </>
  );
}
