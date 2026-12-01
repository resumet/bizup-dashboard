"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";

export function RefreshIntakes() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      onClick={() => startTransition(() => router.refresh())}
    >
      {pending ? "불러오는 중…" : "수집 현황 새로고침"}
    </Button>
  );
}

export function CreateIntake({
  courses,
  initialCourseId,
}: {
  courses: Array<{
    id: string;
    name: string;
    instructor_name: string;
    cohort: string;
  }>;
  initialCourseId?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(Boolean(initialCourseId));

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button disabled={!courses.length}>강사 카드 만들기</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>강사 카드 만들기</DialogTitle>
          <DialogDescription>
            기존 강의를 선택해 강사 정보 수집 카드를 만듭니다.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={async (event) => {
            event.preventDefault();
            const courseId = new FormData(event.currentTarget).get("courseId");
            setBusy(true);
            setError("");
            try {
              const response = await fetch("/api/instructor-intakes", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ courseId }),
              });
              const result = await response.json();
              if (!response.ok) throw new Error(result.message);
              if (response.status === 201) toast("강사 카드를 만들었습니다.");
              setOpen(false);
              router.push(`/services/instructor-intakes/${result.id}${response.status === 201 ? "?share=1" : ""}`);
              router.refresh();
            } catch (caught) {
              setError(
                caught instanceof Error
                  ? caught.message
                  : "강사 카드를 만들지 못했습니다.",
              );
              setBusy(false);
            }
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="intake-course">기존 강의 선택</Label>
            <select
              id="intake-course"
              name="courseId"
              required
              disabled={busy}
              defaultValue={initialCourseId ?? ""}
              className="h-10 w-full rounded-md border bg-background px-3 text-sm"
            >
              <option value="">강의를 선택해 주세요</option>
              {courses.map((course) => (
                <option key={course.id} value={course.id}>
                  {course.cohort ? `${course.cohort}기 - ` : ""}
                  {course.name}
                  {course.instructor_name ? ` - ${course.instructor_name}` : ""}
                </option>
              ))}
            </select>
          </div>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={busy}
            >
              취소
            </Button>
            <Button type="submit" disabled={busy || !courses.length}>
              {busy ? "만드는 중..." : "만들기"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type ShareState = { token: string; enabled: boolean; revision: number };
type ShareAction = "open" | "close" | "rotate" | "stop";

export function ShareIntake({ id, token, enabled, revision, defaultOpen = false }: ShareState & { id: string; defaultOpen?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(defaultOpen);
  const [confirmedAction, setConfirmedAction] = useState<"rotate" | "stop" | null>(null);
  const [updated, setUpdated] = useState<ShareState | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const share = updated && updated.revision > revision ? updated : { token, enabled, revision };
  const path = `/public/instructor-intake/${share.token}`;
  const url = typeof window === "undefined" ? path : new URL(path, window.location.origin).href;

  async function change(action: ShareAction) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      const response = await fetch(`/api/instructor-intakes/${id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, revision: share.revision }),
      });
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 409) router.refresh();
        throw new Error(result.message || "공유 설정을 변경하지 못했습니다.");
      }
      setUpdated(result);
      setConfirmedAction(null);
      const notices = { open: "공개 링크를 활성화했습니다.", close: "공개 링크를 비활성화했습니다.",
        rotate: "새 공개 링크를 만들었습니다.", stop: "공유를 중지했습니다." };
      toast(notices[action]);
      router.refresh();
    } catch (error) {
      toast(error instanceof Error ? error.message : "공유 설정을 변경하지 못했습니다.", { tone: "error" });
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      toast("공개 링크를 복사했습니다.");
    } catch {
      toast("주소를 직접 선택해 복사해 주세요.", { tone: "error" });
    }
  }

  return <Dialog open={open} onOpenChange={next => {
    if (pending.current) return;
    setOpen(next);
    setConfirmedAction(null);
  }}>
    <DialogTrigger asChild><Button size="sm">공개 입력 페이지</Button></DialogTrigger>
    <DialogContent className="sm:max-w-lg" aria-busy={busy}>
      <DialogHeader>
        <DialogTitle>공개 입력 페이지</DialogTitle>
        <DialogDescription>활성화한 링크를 받은 강사는 로그인 없이 정보를 입력하고 수정할 수 있습니다.</DialogDescription>
      </DialogHeader>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3">
        <strong role="status">{share.enabled ? "공유 중" : "비활성"}</strong>
        <Button variant="outline" disabled={busy || !!confirmedAction} onClick={() => void change(share.enabled ? "close" : "open")}>
          {share.enabled ? "비활성화" : "활성화"}
        </Button>
      </div>
      <div className="space-y-2">
        <Label htmlFor="intake-public-url">공개 입력 주소</Label>
        <Input id="intake-public-url" readOnly value={share.enabled ? url : ""} placeholder="활성화하면 주소가 표시됩니다." onFocus={event => event.target.select()} />
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={!share.enabled || busy || !!confirmedAction} onClick={copy}>복사</Button>
          {share.enabled && !busy && !confirmedAction
            ? <Button variant="outline" asChild><a href={path} target="_blank" rel="noopener noreferrer">새 창에서 열기</a></Button>
            : <Button variant="outline" disabled>새 창에서 열기</Button>}
        </div>
      </div>
      {confirmedAction ? <div className="space-y-3 rounded-lg border p-3">
        <p className="text-sm">{confirmedAction === "stop"
          ? "공유를 중지할까요? 다시 활성화해도 이전 주소로는 접근할 수 없습니다."
          : "새 주소를 만들까요? 이전 주소는 즉시 만료됩니다."}</p>
        <div className="flex justify-end gap-2">
          <Button variant="outline" disabled={busy} onClick={() => setConfirmedAction(null)}>취소</Button>
          <Button variant="destructive" disabled={busy} onClick={() => void change(confirmedAction)}>{confirmedAction === "stop" ? "공유 중지 확인" : "새 링크 만들기 확인"}</Button>
        </div>
      </div> : <DialogFooter>
        {share.enabled && <Button variant="outline" disabled={busy} onClick={() => setConfirmedAction("rotate")}>새 공유 링크 만들기</Button>}
        <Button variant="destructive" disabled={busy} onClick={() => setConfirmedAction("stop")}>공유 중지</Button>
        <Button variant="outline" disabled={busy} onClick={() => setOpen(false)}>닫기</Button>
      </DialogFooter>}
    </DialogContent>
  </Dialog>;
}
