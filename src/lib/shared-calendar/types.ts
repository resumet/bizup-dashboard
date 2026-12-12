export type MeetingType = {
  id: string;
  name: string;
  code: string | null;
  color?: string | null;
};

export type CalendarCourse = { free_webinar_at?: string | null; status?: string | null; id: string; name: string; instructor_name: string; cohort: string | null; wbsImportantDates?: { date: string; title: string }[] };
export type CalendarPerson = { id: string; name: string; active: boolean };
export type CalendarLocationKind = "online" | "tbd" | "custom";

export type CalendarSourceEvent = {
  id: string;
  source: "webinar" | "leave" | "external_marketing_creative";
  title: string;
  event_date: string;
  start_minutes: number;
  time_label: string;
  href: string;
  course_id?: string | null;
};

export type CalendarSearchResult = {
  id: string;
  source: "event" | CalendarSourceEvent["source"];
  title: string;
  event_date: string;
  time_label: string;
  detail_label: string;
  location_label?: string;
  notes?: string;
  course?: CalendarCourse | null;
  href?: string;
};

export type CalendarEvent = {
  id: string;
  title: string;
  event_date: string;
  start_minutes: number;
  duration_minutes: number;
  meeting_type_id: string;
  course_id: string | null;
  notes: string;
  participant_ids: string[];
  location_kind: CalendarLocationKind;
  location_text: string;
  time_tbd: boolean;
  version: number;
  meeting_type: MeetingType;
  course: CalendarCourse | null;
};

export type CalendarSnapshot = {
  kind: "full";
  cursor: string | null;
  events: CalendarEvent[];
  meetingTypes: MeetingType[];
  sources: CalendarSourceEvent[];
  sourcesWarning: string;
};

export type CalendarDelta = {
  kind: "delta";
  cursor: string;
  events: CalendarEvent[];
  removedEventIds: string[];
  sources: CalendarSourceEvent[];
  removedSourceIds: string[];
  meetingTypes?: MeetingType[];
  replaceLeaves?: boolean;
  sourcesWarning?: string;
};

export type CalendarSyncResult = CalendarSnapshot | CalendarDelta;

export type CalendarDraft = {
  title: string;
  eventDate: string;
  startMinutes: number;
  durationMinutes: number;
  meetingTypeId: string;
  courseId: string | null;
  notes: string;
  participantIds: string[];
  locationKind: CalendarLocationKind;
  locationText: string;
  timeTbd: boolean;
};
