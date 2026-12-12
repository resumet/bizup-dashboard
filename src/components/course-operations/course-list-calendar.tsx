"use client";

import { EncoreCourseChip } from "@/components/course-operations/encore-course-chip";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Check, ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { CourseListItem } from "@/lib/course-operations/types";
import { toKoreaDate, toKoreaTime } from "@/lib/course-operations/schedule";
import {
  formatDeadlineDate,
  TASK_DEADLINE_WEEKS,
} from "@/lib/course-operations/task-deadlines";
import { cn } from "@/lib/utils";
import type { CalendarCourseDetails } from "@/lib/course-operations/quick-links";
import { getWebinarDayDifference } from "@/lib/course-operations/webinar-proximity";
import { CourseExtraMenu } from "./course-extra-menu";
import { LinkActions } from "./link-actions";

const WEEKDAYS = ["월", "화", "수", "목", "금", "토", "일"];
const EVENT_TYPES = ["웨비나", "개강일", "교안"] as const;
type EventType = (typeof EVENT_TYPES)[number];
const COURSE_COLORS = [
  {
    event: "bg-blue-100 text-blue-900 hover:bg-blue-200 dark:bg-blue-950 dark:text-blue-100",
    dot: "bg-blue-500",
  },
  {
    event: "bg-violet-100 text-violet-900 hover:bg-violet-200 dark:bg-violet-950 dark:text-violet-100",
    dot: "bg-violet-500",
  },
  {
    event: "bg-emerald-100 text-emerald-900 hover:bg-emerald-200 dark:bg-emerald-950 dark:text-emerald-100",
    dot: "bg-emerald-500",
  },
  {
    event: "bg-amber-100 text-amber-950 hover:bg-amber-200 dark:bg-amber-950 dark:text-amber-100",
    dot: "bg-amber-500",
  },
  {
    event: "bg-rose-100 text-rose-900 hover:bg-rose-200 dark:bg-rose-950 dark:text-rose-100",
    dot: "bg-rose-500",
  },
  {
    event: "bg-cyan-100 text-cyan-950 hover:bg-cyan-200 dark:bg-cyan-950 dark:text-cyan-100",
    dot: "bg-cyan-500",
  },
  {
    event: "bg-orange-100 text-orange-950 hover:bg-orange-200 dark:bg-orange-950 dark:text-orange-100",
    dot: "bg-orange-500",
  },
  {
    event: "bg-fuchsia-100 text-fuchsia-900 hover:bg-fuchsia-200 dark:bg-fuchsia-950 dark:text-fuchsia-100",
    dot: "bg-fuchsia-500",
  },
] as const;

type CourseCalendarEvent = {
  id: string;
  courseId: string;
  courseName: string;
  status: CourseListItem["status"];
  instructorName: string;
  date: string;
  label: string;
  eventName: EventType;
  detail: string;
  colorIndex: number;
  completed?: boolean;
};

function CalendarCourseMarker({ status }: { status?: CourseListItem["status"] }) {
  if (status === "preparing") return <span role="img" aria-label="준비중" title="준비중">🏃 </span>;
  return <EncoreCourseChip status={status} />;
}

function dateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(value);
  if (!match) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function buildMonthDays(month: Date) {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const mondayOffset = (first.getDay() + 6) % 7;
  const start = new Date(first);
  start.setDate(first.getDate() - mondayOffset);
  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    return date;
  });
}

function buildEvents(courses: CourseListItem[]) {
  return courses.flatMap<CourseCalendarEvent>((course, colorIndex) => {
    const webinarDate = toKoreaDate(course.free_webinar_at);
    const startsDate = toKoreaDate(course.starts_at);
    return [
      {
        id: `${course.id}-webinar`,
        courseId: course.id,
        courseName: course.name,
        status: course.status,
        instructorName: course.instructor_name,
        date: webinarDate,
        label: `${course.name} | 무료 웨비나 ${toKoreaTime(course.free_webinar_at)}`,
        eventName: "웨비나",
        detail: `${toKoreaTime(course.free_webinar_at)} 시작`,
        colorIndex,
      },
      {
        id: `${course.id}-starts`,
        courseId: course.id,
        courseName: course.name,
        status: course.status,
        instructorName: course.instructor_name,
        date: startsDate,
        label: `${course.name} | 개강일`,
        eventName: "개강일",
        detail: "강의 개강",
        colorIndex,
      },
      ...course.required_tasks
        .filter((task) => task.key === "course-materials" && task.dueDate)
        .map((task) => ({
          id: `${course.id}-${task.key}`,
          courseId: course.id,
          courseName: course.name,
          status: course.status,
          instructorName: course.instructor_name,
          date: task.dueDate,
          label: `${course.name} | ${task.title}`,
          eventName: "교안" as const,
          detail: `무료 웨비나 ${TASK_DEADLINE_WEEKS[task.key]}주 전 | ${task.completed ? "작업 완료" : "진행 중"}`,
          colorIndex,
          completed: task.completed,
        })),
    ];
  });
}

function getInitialMonth(events: CourseCalendarEvent[]) {
  const today = new Date();
  if (events.some((event) => event.date === dateKey(today))) return today;
  const datedEvents = events
    .map((event) => parseDate(event.date))
    .filter((date): date is Date => Boolean(date));
  const todayStart = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
  );
  const upcoming = datedEvents
    .filter((date) => date >= todayStart)
    .toSorted((a, b) => a.getTime() - b.getTime());
  if (upcoming[0]) return upcoming[0];
  const latestPast = datedEvents.toSorted(
    (a, b) => b.getTime() - a.getTime(),
  )[0];
  return latestPast ?? today;
}

function CalendarCourseInformation({ courseId }: { courseId: string }) {
  const [details, setDetails] = useState<CalendarCourseDetails | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(`/api/course-operations/${encodeURIComponent(courseId)}/calendar-details`, {
          cache: "no-store", signal: controller.signal,
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || "강의 일정 정보를 불러오지 못했습니다.");
        if (!controller.signal.aborted) setDetails(result);
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "강의 일정 정보를 불러오지 못했습니다.");
      }
    }
    void load();
    return () => controller.abort();
  }, [courseId, attempt]);

  if (error) return <div className="flex items-center justify-between gap-2 text-sm">
    <span role="alert">{error}</span>
    <Button type="button" variant="outline" size="sm" onClick={() => { setError(""); setAttempt(n => n + 1); }}>다시 불러오기</Button>
  </div>;
  if (!details) return <p role="status" className="text-sm text-muted-foreground">신청자 수와 링크를 불러오는 중입니다.</p>;
  return <dl className="min-w-0 space-y-3">
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-sm font-medium">무료강의 신청자</dt>
      <dd className="font-semibold tabular-nums">{details.applicantCount === null ? "명단 미수집" : `${details.applicantCount.toLocaleString("ko-KR")}명`}</dd>
    </div>
    {details.links.map(({ label, url }) => <div key={label} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 border-t pt-3">
      <dt className="text-sm font-medium">{label}</dt>
      <dd className="col-start-1 row-start-2 break-all text-sm text-muted-foreground">{url || "미등록"}</dd>
      <dd className="col-start-2 row-span-2 row-start-1 flex gap-1"><LinkActions value={url} label={label} /></dd>
    </div>)}
  </dl>;
}

export function CourseListCalendar({ courses, displayedMonth, onNavigate }: {
  courses: CourseListItem[]; displayedMonth: string | null; onNavigate: (month: string) => void;
}) {
  const router = useRouter();
  const events = useMemo(() => buildEvents(courses), [courses]);
  const [selectedTypes, setSelectedTypes] = useState<readonly EventType[]>(EVENT_TYPES);
  const visibleEvents = events.filter(event => selectedTypes.includes(event.eventName));
  const initialMonth = useMemo(() => getInitialMonth(events), [events]);
  const month = (displayedMonth && parseDate(`${displayedMonth}-01`)) || initialMonth;
  const [selectedEvent, setSelectedEvent] =
    useState<CourseCalendarEvent | null>(null);
  const days = buildMonthDays(month);
  const today = toKoreaDate(new Date().toISOString());
  const daysUntilEvent = selectedEvent && getWebinarDayDifference(selectedEvent.date, today);

  function moveMonth(offset: number) {
    onNavigate(dateKey(new Date(month.getFullYear(), month.getMonth() + offset, 1)).slice(0, 7));
  }

  return (
    <>
    <Card>
      <CardHeader>
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <CardTitle>전체 강의 일정</CardTitle>
          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              aria-label="이전 달"
              onClick={() => moveMonth(-1)}
            >
              <ChevronLeft />
            </Button>
            <strong className="min-w-28 text-center text-base tabular-nums">
              {month.getFullYear()}년 {month.getMonth() + 1}월
            </strong>
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              aria-label="다음 달"
              onClick={() => moveMonth(1)}
            >
              <ChevronRight />
            </Button>
          </div>
        </div>
        <div role="group" aria-label="표시할 일정" className="flex flex-wrap gap-2">
          {EVENT_TYPES.map(type => {
            const selected = selectedTypes.includes(type);
            return (
              <Button key={type} type="button" size="sm" className="rounded-full"
                variant={selected ? "default" : "outline"} aria-pressed={selected}
                onClick={() => setSelectedTypes(current => current.includes(type)
                  ? current.filter(item => item !== type) : [...current, type])}>
                {selected && <Check aria-hidden="true" />}
                {type}
              </Button>
            );
          })}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
          {courses.map((course, index) => (
            <span key={course.id} className="flex items-center gap-1.5 text-xs">
              <i
                className={cn(
                  "inline-block size-2.5 rounded-full",
                  COURSE_COLORS[index % COURSE_COLORS.length].dot,
                )}
              />
              <CalendarCourseMarker status={course.status} />{course.name}
            </span>
          ))}
        </div>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <div className="min-w-[900px]">
          <div className="grid grid-cols-7 border-l border-t">
            {WEEKDAYS.map((weekday, index) => (
              <div
                key={weekday}
                className={cn(
                  "border-b border-r bg-muted/40 py-2 text-center text-xs font-medium",
                  index === 5 && "text-blue-600",
                  index === 6 && "text-red-600",
                )}
              >
                {weekday}
              </div>
            ))}
            {days.map((date) => {
              const key = dateKey(date);
              const dayEvents = visibleEvents.filter((event) => event.date === key);
              const inMonth = date.getMonth() === month.getMonth();
              return (
                <div
                  key={key}
                  className={cn(
                    "min-h-32 border-b border-r p-2",
                    !inMonth && "bg-muted/20 text-muted-foreground/50",
                  )}
                >
                  <span
                    className={cn(
                      "inline-flex size-6 items-center justify-center rounded-full text-xs tabular-nums",
                      key === today &&
                        "bg-primary font-semibold text-primary-foreground",
                    )}
                  >
                    {date.getDate()}
                  </span>
                  <div className="mt-1 space-y-1">
                    {dayEvents.map((event) => {
                      const color =
                        COURSE_COLORS[event.colorIndex % COURSE_COLORS.length];
                      return (
                        <button
                          type="button"
                          key={event.id}
                          title={`${event.status === "preparing" ? "🏃 " : ""}${event.label} (더블클릭하여 강의 수정)`}
                          onClick={() => setSelectedEvent(event)}
                          onDoubleClick={() => {
                            setSelectedEvent(null);
                            router.push(
                              `/services/course-operations/${event.courseId}`,
                            );
                          }}
                          className={cn(
                            "block w-full rounded px-2 py-1.5 text-left text-sm font-medium leading-5 transition-colors",
                            color.event,
                            event.completed && "line-through opacity-60",
                          )}
                        >
                          <CalendarCourseMarker status={event.status} />{event.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </CardContent>
    </Card>
    <Dialog
      open={Boolean(selectedEvent)}
      onOpenChange={(open) => {
        if (!open) setSelectedEvent(null);
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{selectedEvent?.eventName}</DialogTitle>
          <DialogDescription>
            <CalendarCourseMarker status={selectedEvent?.status} />{selectedEvent?.courseName} | {selectedEvent?.instructorName}
          </DialogDescription>
        </DialogHeader>
        <dl className="grid gap-3 rounded-lg border bg-muted/20 p-4">
          <div className="grid grid-cols-[70px_1fr] gap-3">
            <dt className="text-muted-foreground">일정</dt>
            <dd className="font-medium tabular-nums">
              {formatDeadlineDate(selectedEvent?.date ?? "")}
              {daysUntilEvent !== null && <span className="ml-2 text-sm text-muted-foreground">
                {daysUntilEvent === 0 ? "오늘" : daysUntilEvent > 0 ? `${daysUntilEvent}일 남음` : `${-daysUntilEvent}일 지남`}
              </span>}
            </dd>
          </div>
          <div className="grid grid-cols-[70px_1fr] gap-3">
            <dt className="text-muted-foreground">상세</dt>
            <dd className="font-medium">{selectedEvent?.detail}</dd>
          </div>
        </dl>
        {selectedEvent && <CalendarCourseInformation key={selectedEvent.courseId} courseId={selectedEvent.courseId} />}
        <DialogFooter>
          {selectedEvent && <CourseExtraMenu courseId={selectedEvent.courseId} />}
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </>
  );
}
