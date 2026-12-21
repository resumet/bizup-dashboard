import { useEffect, useState, useRef } from "react";
import type { JSONContent } from "@tiptap/core";
import { accepted } from "./adapters";
import { web } from "./codec";
import { toast } from "@/components/ui/toast";

type Page = {
  node: JSONContent;
  source: { page: number; bbox: number[]; confidence: number; method: string };
};
type Props = {
  documentId: string;
  accessToken?: string;
  append: (nodes: JSONContent[]) => void;
  close: () => void;
};
export default function Pdf({ documentId, accessToken, append, close }: Props) {
  const dialog = useRef<HTMLDialogElement>(null),
    controller = useRef<AbortController | null>(null);
  const [stage, setStage] = useState(""),
    [nodes, setNodes] = useState<JSONContent[]>([]);
  useEffect(() => {
    const d = dialog.current!;
    d.showModal();
    return () => {
      d.close();
      controller.current?.abort();
    };
  }, []);
  async function convert(file: File) {
    controller.current = new AbortController();
    const { signal } = controller.current;
    const api = "/api/course-document-pdfs";
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (accessToken) headers["x-course-access-token"] = accessToken;
    async function request(method: string, data?: object, suffix = "") {
      const res = await accepted(
        await fetch(api + suffix, {
          signal,
          headers,
          method,
          body: data ? JSON.stringify(data) : undefined,
          cache: "no-store",
        }),
      );
      return res.json();
    }
    try {
      setNodes([]);
      setStage("파일 확인 중");
      if (file.size > 50 * 1024 * 1024)
        throw Error("PDF는 50 MiB 이하로 나누어 주세요.");
      if ((await file.slice(0, 5).text()) !== "%PDF-")
        throw Error("PDF 파일을 선택해 주세요.");
      const bytes = await crypto.subtle.digest(
        "SHA-256",
        await file.arrayBuffer(),
      );
      const sha256 = Array.from(new Uint8Array(bytes), (n) =>
        n.toString(16).padStart(2, "0"),
      ).join("");
      const { id, uploadUrl } = await request("POST", {
        documentId,
        fileName: file.name,
        fileSize: file.size,
        mime: file.type,
        sha256,
        options: { output: "page_images" },
      });
      if (!id || !web(uploadUrl)) throw Error("업로드 준비 실패");
      setStage("PDF 전송 중");
      await accepted(
        await fetch(uploadUrl, {
          signal,
          method: "PUT",
          body: file,
          headers: { "Content-Type": "application/pdf" },
        }),
      );
      await request("PATCH", { documentId, id, action: "queue" });
      while (!signal.aborted) {
        const job = (
          await request(
            "GET",
            undefined,
            "?documentId=" +
              encodeURIComponent(documentId) +
              "&selectedId=" +
              encodeURIComponent(id),
          )
        ).imports?.[0];
        if (!job || job.status === "failed")
          throw Error("페이지 변환에 실패했습니다.");
        if (job.result?.version === 2) {
          const pages: Page[] = job.result.blocks;
          if (
            !pages.length ||
            pages.some(
              (b) =>
                b.node.type !== "image" ||
                b.source.method !== "render" ||
                !web(b.node.attrs?.src),
            )
          )
            throw Error("페이지를 불러오지 못했습니다.");
          setNodes(
            pages.map(({ node, source: s }) => ({
              ...node,
              attrs: {
                ...node.attrs,
                blockId: crypto.randomUUID(),
                sourceJobId: id,
                sourcePage: s.page,
                sourceBbox: s.bbox,
                sourceConfidence: s.confidence,
                extractionMethod: s.method,
                userEdited: false,
              },
            })),
          );
          break;
        }
        setStage("페이지 변환 " + job.progress + "%");
        await new Promise((resolve) => setTimeout(resolve, 2500));
      }
    } catch (e) {
      if (!signal.aborted)
        toast(e instanceof Error ? e.message : "PDF 변환 실패", {
          tone: "error",
        });
    } finally {
      if (!signal.aborted) setStage("");
    }
  }
  return (
    <dialog ref={dialog} onCancel={close} className="tt-modal tt-photo">
      <h2>PDF 가져오기</h2>
      <input
        type="file"
        accept="application/pdf"
        disabled={!!stage}
        onChange={(ev) => {
          const file = ev.target.files?.[0];
          if (file) void convert(file);
          ev.target.value = "";
        }}
      />
      <p role="status">{stage}</p>
      {nodes.map((n, i) => (
        <div
          key={i}
          className="h-64 bg-contain bg-center bg-no-repeat"
          style={{
            backgroundImage: "url(" + JSON.stringify(n.attrs?.src) + ")",
          }}
        >
          {i + 1}쪽
        </div>
      ))}
      <footer>
        <button onClick={close}>취소</button>
        <button
          disabled={!nodes.length}
          className="tt-primary"
          onClick={() => append(nodes)}
        >
          본문 끝에 추가
        </button>
      </footer>
    </dialog>
  );
}
