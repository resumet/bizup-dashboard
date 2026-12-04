"use client";
import { useState, useTransition } from "react";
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
import { PublicInputShareDialog, type ShareState } from "@/components/ui/public-input-share-dialog";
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

export function ShareIntake({ id, ...state }: ShareState & { id: string; defaultOpen?: boolean }) {
  return <PublicInputShareDialog {...state} endpoint={`/api/instructor-intakes/${id}`} publicPath="/public/instructor-intake"
    description="활성화한 링크를 받은 강사는 로그인 없이 정보를 입력하고 수정할 수 있습니다." />;
}
