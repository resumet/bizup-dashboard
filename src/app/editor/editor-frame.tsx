"use client";

import { useEffect, useRef } from "react";
import { toast } from "@/components/ui/toast";

export function EditorFrame({ src }: { src: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    function receive(event: MessageEvent) {
      if (event.origin !== window.location.origin || event.source !== frame.current?.contentWindow) return;
      if (event.data === "editor:course-selected") {
        const url = new URL(location.href);
        url.searchParams.delete("courseId");
        window.history.replaceState(window.history.state, "", url);
      }
      if (event.data === "editor:course-imported") toast("강의 정보를 상세페이지에 저장했습니다.");
      if (event.data === "editor:name-saved") toast("이름을 저장했습니다.");
      if (event.data === "editor:deleted") toast("파일을 삭제했습니다.");
      if (event.data === "editor:template-saved") toast("이 브라우저의 기본 템플릿으로 저장했습니다.");
      if (event.data === "editor:template-cleared") toast("기본 템플릿을 해제했습니다.");
      if (event.data === "editor:template-failed") toast("기본 템플릿을 처리하지 못했습니다.", { tone: "error" });
      if (event.data === "editor:save-failed") toast("파일을 저장하지 못했습니다.", { tone: "error" });
      if (event.data === "editor:course-failed") toast("상세페이지 저장에 실패했습니다.", { tone: "error" });
    }
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, []);
  return <iframe ref={frame} title="강의 상세페이지 편집기" src={src} className="h-full w-full border-0" />;
}
