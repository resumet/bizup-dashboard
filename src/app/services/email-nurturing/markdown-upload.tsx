import { useRef, useState } from "react";
import { Upload } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import type { Dashboard } from "@/lib/email-nurturing/dashboard";
import type { importNurtureMarkdown } from "@/lib/email-nurturing/markdown-import";
import { stageName } from "@/lib/email-nurturing/model";
import type { Act } from "./manager";

type Plan = ReturnType<typeof importNurtureMarkdown> & {
  source: string;
  versions: Record<string, string | null>;
};
export function MarkdownUpload({ d, act }: { d: Dashboard; act: Act }) {
  const file = useRef<HTMLInputElement>(null);
  const [plan, setPlan] = useState<Plan>();
  const [busy, setBusy] = useState(false);
  async function read(f: File) {
    setBusy(true);
    try {
      if (!/\.md$/i.test(f.name) || f.size > 512000)
        throw Error("500KB 이하의 MD 파일을 선택하세요.");
      const [{ draftVersions, importNurtureMarkdown }, source] =
        await Promise.all([
          import("@/lib/email-nurturing/markdown-import"),
          f.text(),
        ]);
      const versions = draftVersions(d.templates);
      const result = importNurtureMarkdown(
        source,
        d.course.free_webinar_at,
        versions,
      );
      setPlan({ ...result, source, versions });
    } catch (e) {
      toast(
        e instanceof Error &&
          /[가-힣]/.test(e.message) &&
          e.message.length < 200
          ? e.message
          : "MD 파일의 YAML 형식과 단계별 내용을 확인하세요.",
        { tone: "error" },
      );
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (!plan || busy) return;
    setBusy(true);
    try {
      if (
        await act(
          { action: "import-md", source: plan.source, versions: plan.versions },
          "자동 발송 초안 9개를 저장했습니다.",
        )
      )
        setPlan(undefined);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <input
        ref={file}
        type="file"
        accept=".md"
        hidden
        aria-label="이메일 육성 MD 파일"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void read(f);
        }}
      />
      <button
        type="button"
        className="inline-flex items-center justify-center gap-2 rounded-md border px-3 py-2 text-sm font-medium hover:bg-muted"
        disabled={busy}
        onClick={() => file.current?.click()}
      >
        <Upload size={16} /> MD 일괄 등록
      </button>
      <Dialog
        open={!!plan}
        onOpenChange={(open) => {
          if (!open && !busy) setPlan(undefined);
        }}
      >
        <DialogContent
          aria-describedby={undefined}
          className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl"
        >
          <DialogHeader>
            <DialogTitle>자동 발송 초안 9개 등록</DialogTitle>
          </DialogHeader>
          {plan && (
            <>
              <div className="text-sm">
                <strong>{plan.title}</strong>
                <p>
                  {plan.instructor} · {plan.at}
                </p>
                <p>
                  저장할 강의 · {d.course.name} ({d.course.instructor_name})
                </p>
              </div>
              <ol className="divide-y rounded-lg border px-3 text-sm">
                {plan.drafts.map(({ schedule: s, content }) => (
                  <li
                    key={s.step}
                    className="grid grid-cols-[8rem_1fr] gap-2 py-2"
                  >
                    <strong>
                      {s.delayMinutes != null
                        ? "신청 " +
                          s.delayMinutes.toLocaleString("ko-KR") +
                          "분 후"
                        : stageName(s.step) +
                          (s.days ? " " + s.time.slice(0, 5) : "")}
                    </strong>
                    <div>
                      {content.subject}
                      <p className="text-xs text-muted-foreground">
                        {content.preview}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
              <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
                {plan.warnings.map((w) => (
                  <p key={w}>{w}</p>
                ))}
                <p className="mt-2 font-semibold">
                  기존 9단계 초안과 저장하지 않은 편집 내용이 교체됩니다. 진행
                  중인 발송 설정은 유지되며 새 초안은 발송되지 않습니다.
                </p>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  className="rounded-md border px-4 py-2"
                  disabled={busy}
                  onClick={() => setPlan(undefined)}
                >
                  취소
                </button>
                <button
                  type="button"
                  className="rounded-md bg-blue-600 px-4 py-2 text-white"
                  disabled={busy}
                  onClick={() => void save()}
                >
                  {busy ? "저장 중" : "초안 9개 저장"}
                </button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
