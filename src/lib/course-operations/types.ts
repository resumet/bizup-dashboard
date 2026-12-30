import type { CourseStatus } from "./course-status";

export type CourseOptionDraft = {
  id?: string;
  name: string;
  listPrice: string;
  salePrice: string;
  groupChatLink: string;
  entryCode: string;
};

export type YoutubeAppearanceDraft = {
  channelName: string;
  channelUrl: string;
  videoUrl: string;
  landingUtm: string;
};

export type LiveVideoDraft = {
  name: string;
  videoUrl: string;
  note: string;
};

export type CourseCustomLinkDraft = {
  name: string;
  url: string;
};

export type YoutubeChannelSuggestion = {
  rsPercent?: number | null;
  appearanceFee?: number | null;
  channelId?: string;
  channelName: string;
  channelUrl: string;
  alias?: string | null;
};

export type CourseRequiredTaskKey =
  | "free-webinar-assets"
  | "paid-course-assets"
  | "course-materials";

export type CourseRequiredTask = {
  key: CourseRequiredTaskKey;
  title: string;
  dueDate: string;
  completed: boolean;
};

export type CourseOperationsDraft = {
  name: string;
  instructorName: string;
  instructorNickname: string;
  cohort: string;
  freeWebinarAt: string;
  startsAt: string;
  earlyBirdEvent: string;
  first50Event: string;
  courseDifferentiation: string;
  landingPageLink: string;
  googleAdLink: string;
  googleAdShortLink: string;
  kakaoAdLink: string;
  kakaoAdShortLink: string;
  naverAdLink: string;
  naverAdShortLink: string;
  googleLandingPageLink: string;
  googleLandingPageQrLink: string;
  landingPageQrLink: string;
  freeKakaoRoom1Link: string;
  freeKakaoRoom1ShortLink: string;
  freeKakaoRoom2Link: string;
  freeKakaoRoom2ShortLink: string;
  paidKakaoRoomLink: string;
  paidKakaoRoomEntryCode: string;
  paidKakaoRoom2Link: string;
  paidKakaoRoom2EntryCode: string;
  paidChatQuestionFormLink: string;
  paidChatQuestionResponsesLink: string;
  communicationRoomLink: string;
  communicationRoomShortLink: string;
  paymentLink: string;
  basicPaymentPageLink: string;
  inquiryLink: string;
  curriculumLink: string;
  preBlogLink1: string;
  preBlogLink2: string;
  freeGiftLink: string;
  freeGiftShortLink: string;
  paymentGuideShortLink: string;
  replayGuideShortLink: string;
  courseViewingLink: string;
  encoreZoomUrl: string;
  courseMaterialsLink: string;
  freeGiftFolderLink: string;
  courseCanvaLink: string;
  preQuestionFormLink: string;
  preQuestionResponsesLink: string;
  customLinks: CourseCustomLinkDraft[];
  options: CourseOptionDraft[];
  youtubeAppearances: YoutubeAppearanceDraft[];
  liveVideos: LiveVideoDraft[];
  rosterJobIds: string[];
  messageProjectIds: string[];
  freeAddressBookId: string;
  requiredTasks: CourseRequiredTask[];
};

export type CourseOperationsInput = Omit<
  CourseOperationsDraft,
  "options" | "googleAdLink" | "kakaoAdLink" | "naverAdLink"
> & {
  options: Array<{
    name: string;
    listPrice: number;
    salePrice: number;
    groupChatLink: string;
    entryCode: string;
  }>;
};

export type CourseSummary = {
  course_page_link_count: number;
  chatAudienceAlert?: string;
  chatRoomMembers?: number | null;
  id: string;
  status: CourseStatus;
  name: string;
  instructor_name: string;
  banner_image_path: string;
  free_webinar_at: string;
  starts_at: string;
  updated_at: string;
  required_tasks: CourseRequiredTask[];
  course_options: Array<{ id: string }>;
  course_jobs: Array<{ id: string }>;
  message_studio_projects: Array<{ id: string }>;
  cohort: string;
  nova_settled: boolean;
  instructor_settled: boolean;
  landing_page_link: string;
  free_kakao_room_1_link: string;
  free_kakao_room_2_link: string;
  paid_kakao_room_link: string;
  payment_link: string;
  curriculum_link: string;
  course_materials_link: string;
  wbs_total_item_count: number;
  wbs_overdue_item_count: number;
  google_ad_lead_cost: number | null;
  free_applicant_count: number | null;
  meta_ad_lead_cost: number | null;
  ad_performance_dashboard_id: string | null;
};

export type CourseYoutubeAppearanceSummary = {
  id: string;
  revision: number;
  channel_name: string;
  request_status: string;
  note: string | null;
  filming_completed: boolean;
  appearance_fee: number | null;
  rs_percent: number | null;
};

export type CourseListItem = Pick<CourseSummary,
  | "instructor_settled"
  | "id" | "status" | "name" | "instructor_name" | "cohort" | "banner_image_path"
  | "free_webinar_at" | "starts_at" | "updated_at" | "required_tasks" | "course_page_link_count"
  | "wbs_total_item_count" | "wbs_overdue_item_count" | "google_ad_lead_cost" | "meta_ad_lead_cost"
  | "ad_performance_dashboard_id" | "free_applicant_count" | "chatRoomMembers" | "chatAudienceAlert"
> & {
  youtube_confirmed_count: number;
  youtube_appearances?: CourseYoutubeAppearanceSummary[];
  payoutMonth?: string;
  payoutMonthSource?: string;
};

export type LinkableRosterJob = {
  id: string;
  name: string;
  default_course_name: string | null;
  valid_count: number;
  course_id: string | null;
  latest_version: number;
};

export type LinkableMessageProject = {
  id: string;
  course_name: string;
  instructor_name: string;
  updated_at: string;
  course_id: string | null;
  message_studio_resources: Array<{
    position: number;
    generated_text: string;
  }>;
  generated_count?: number;
  resources_loaded?: boolean;
};

export type AddressBookSummary = {
  id: string;
  name: string;
  contact_count: number;
  updated_at: string;
};

export type CourseStudentPreview = {
  id: string;
  name: string;
  phone: string;
  email: string;
  memo: string;
  sourceJobId: string;
  sourceJobName: string;
};

export type CombinedCourseRosterRow = RosterRow & {
  sourceJobId: string;
  sourceJobName: string;
};

export type CourseRosterAnalysis = {
  sourceJobIds: string[];
  totalCount: number;
  groupChatJoinedCount: number;
  sourceItems: Array<{
    source: string;
    count: number;
    percentage: number;
  }>;
  optionItems: Array<{
    optionName: string;
    count: number;
    percentage: number;
  }>;
};

export type FreeStudentPreview = {
  id: string;
  name: string;
  phone: string;
  email: string;
  sourceAddressBookId: string;
};

export type CourseStudentsSectionData = {
  rosterJobs: LinkableRosterJob[];
  addressBooks: AddressBookSummary[];
  paidStudentPreview: CourseStudentPreview[];
  paidRosterAnalysis?: CourseRosterAnalysis;
  freeStudentPreview: FreeStudentPreview[];
};

export type CourseSalesSectionData = {
  earlyBirdEvent: string;
  first50Event: string;
  courseDifferentiation: string;
  options: CourseOptionDraft[];
};

export type CourseMessagesSectionData = {
  messageProjects: LinkableMessageProject[];
};

export type CourseMessageContentData = {
  projectId: string;
  resources: LinkableMessageProject["message_studio_resources"];
};

export type CourseVideosSectionData = {
  youtubeChannelSuggestions: YoutubeChannelSuggestion[];
  youtubeAppearances: YoutubeAppearanceDraft[];
  liveVideos: LiveVideoDraft[];
};
import type { RosterRow } from "@/lib/jobs/types";
