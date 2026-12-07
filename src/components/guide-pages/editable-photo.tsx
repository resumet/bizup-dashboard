"use client";

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import Image from "next/image";
import ImageExtension from "@tiptap/extension-image";
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from "@tiptap/react";
import { GuideImageEditor } from "@/components/replay-guide/image-editor";
import { toast } from "@/components/ui/toast";

type PhotoContext = {
  guideId: string;
  revisions: Record<string, number>;
  refresh: (path: string) => void;
  stageImage: (file: File) => string;
};
const Photos = createContext<PhotoContext | null>(null);

export function GuidePhotos({ guideId, stageImage, children }: Pick<PhotoContext, "guideId" | "stageImage"> & { children: ReactNode }) {
  const [revisions, setRevisions] = useState<Record<string, number>>({});
  function refresh(path: string) {
    setRevisions(current => ({ ...current, [path]: (current[path] ?? 0) + 1 }));
  }
  return <Photos.Provider value={{ guideId, revisions, refresh, stageImage }}>{children}</Photos.Provider>;
}

function EditablePhoto({ node, updateAttributes }: NodeViewProps) {
  const photos = useContext(Photos);
  const { src, alt, title, width, height } = node.attrs;
  const url = src && URL.canParse(src, window.location.href) ? new URL(src, window.location.href) : null;
  const webImage = url && (url.protocol === "http:" || url.protocol === "https:");
  const match = webImage && url.origin === window.location.origin && /^\/api\/guide-pages\/([^/]+)\/images\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/iu.exec(url.pathname);
  const path = photos && match && match[1] === photos.guideId ? url.pathname : null;
  const staged = typeof src === "string" && src.startsWith("blob:");
  const displaySrc = path && photos ? `${path}?editor=${photos.revisions[path] ?? 0}` : src;
  const loadRemote = useCallback(async (signal: AbortSignal) => {
    const response = await fetch("/api/guide-pages/photo-editor-source", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: src }), signal,
    });
    if (!response.ok) throw new Error("원본 사진을 읽을 수 없습니다.");
    return response.blob();
  }, [src]);

  async function replace(file: File) {
    if (photos && !path) {
      updateAttributes({ src: photos.stageImage(file) });
      toast("수정본을 초안에 적용했습니다.", { tone: "info" });
      return;
    }
    if (!path || !photos) throw new Error("첨부된 사진을 찾을 수 없습니다.");
    const data = new FormData();
    data.set("file", file);
    const response = await fetch(path, { method: "PUT", body: data });
    if (!response.ok) {
      const result = await response.json().catch(() => null);
      throw new Error(result?.message ?? "사진을 교체하지 못했습니다.");
    }
    photos.refresh(path);
    toast("수정본으로 교체했습니다.");
  }

  return <NodeViewWrapper contentEditable={false} className="relative">
    <Image src={displaySrc} alt={alt ?? ""} title={title ?? undefined} width={width || 1200} height={height || 675} unoptimized />
    {photos && (webImage || staged) && <div className="absolute top-2 right-2">
      <GuideImageEditor existingSrc={displaySrc} loadExistingImage={webImage && url.origin !== window.location.origin ? loadRemote : undefined} onSave={replace} />
    </div>}
  </NodeViewWrapper>;
}

export const EditableGuideImage = ImageExtension.extend({
  addNodeView() { return ReactNodeViewRenderer(EditablePhoto); },
});
