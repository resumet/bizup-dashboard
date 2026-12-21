"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { ArrowLeft } from "lucide-react";
import { ProductionEditor } from "@/components/course-documents/production-editor";
import type { Controls } from "@/features/document-editor-v2/editor";
import { PublicInputShareDialog, type ShareState } from "@/components/ui/public-input-share-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/toast";
import { validateCourseDocumentImageFile } from "@/lib/course-documents/image-file";
import { emptyGuideShareCard, type GuideShareCard } from "@/lib/guide-pages/share-card";
import type { CourseDocumentBlock } from "@/lib/course-documents/types";
import type { GuideMode } from "@/lib/guide-pages/input";
import { HtmlGuideEditor } from "./html-guide-editor";

type Guide = { title: string; content: CourseDocumentBlock[]; html: string | null; version: number; share: ShareState; shareCard: GuideShareCard };

export function GuideEditor({ id, mode, page }: { id: string; mode: GuideMode; page?: Guide }) {
  const [version, setVersion] = useState(page?.version ?? 0);
  const savedVersion = useRef(version);
  const controls = useRef<Controls>(null);
  const pending = useRef(false);
  const share = page?.share ?? { token: "", enabled: false, revision: 0 };
  const [savedCard, setSavedCard] = useState(page?.shareCard ?? emptyGuideShareCard);
  const [card, setCard] = useState(savedCard);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const dirty = card.title !== savedCard.title || card.description !== savedCard.description || card.imagePath !== savedCard.imagePath;
  const preview = card.imagePath;
  useEffect(() => () => { if (preview?.startsWith("blob:")) URL.revokeObjectURL(preview); }, [preview]);

  function selectImage(file: File | null) {
    try {
      if (file) validateCourseDocumentImageFile(file);
      const imagePath = file ? URL.createObjectURL(file) : null;
      setImageFile(file);
      controls.current?.changed();
      setCard(current => ({ ...current, imagePath }));
    } catch (error) { toast(error instanceof Error ? error.message : "이미지를 확인해 주세요.", { tone: "error" }); }
  }

  async function save(title: string, body: { mode: "html"; html: string } | { mode: "rich"; content: CourseDocumentBlock[] }) {
    if (pending.current) throw new Error("저장 중입니다.");
    pending.current = true;
    try {
      const shareCard = { ...card, title: card.title.trim(), description: card.description.trim() };
      if (imageFile) {
        const form = new FormData();
        form.set("file", imageFile);
        const upload = await fetch(`/api/guide-pages/${id}/images`, { method: "POST", body: form });
        const image = await upload.json();
        if (!upload.ok || !image.url) throw new Error(image.message ?? "대표 이미지를 업로드하지 못했습니다.");
        shareCard.imagePath = new URL(image.url, window.location.origin).pathname;
      }
      const response = await fetch(`/api/guide-pages/${id}`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title, ...body, version: savedVersion.current, shareCard }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? "문서를 저장하지 못했습니다.");
      savedVersion.current = result.version;
      setVersion(result.version);
      setSavedCard(shareCard);
      setImageFile(current => current === imageFile ? null : current);
      setCard(current => ({
        title: current.title === card.title ? shareCard.title : current.title,
        description: current.description === card.description ? shareCard.description : current.description,
        imagePath: current.imagePath === card.imagePath ? shareCard.imagePath : current.imagePath,
      }));
      if (!version) window.history.replaceState(null, "", `/services/guide-pages/${id}`);
    } finally { pending.current = false; }
  }

  const shareCardPanel = <aside aria-labelledby="guide-share-card-title" className="min-w-0 space-y-4 rounded-xl border bg-background p-4 shadow-sm">
    <h2 id="guide-share-card-title" className="font-semibold">공유 카드</h2>
    <div className="space-y-2">
      <Label htmlFor="guide-share-image">대표 이미지</Label>
      {preview && <Image src={preview} alt="공유 대표 이미지 미리보기" width={480} height={252} unoptimized
        className="max-h-44 w-full rounded-md bg-muted object-contain" />}
      <Input id="guide-share-image" type="file" accept="image/jpeg,image/png,image/webp" onChange={event => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (file) selectImage(file);
      }} />
      {preview && <Button type="button" size="sm" variant="outline" onClick={() => selectImage(null)}>이미지 제거</Button>}
    </div>
    <div className="space-y-2">
      <Label htmlFor="guide-share-title">공유 제목</Label>
      <Input id="guide-share-title" placeholder="비워 두면 문서 제목을 사용합니다" maxLength={200} value={card.title}
        onChange={event => { setCard({ ...card, title: event.target.value }); controls.current?.changed(); }} />
    </div>
    <div className="space-y-2">
      <Label htmlFor="guide-share-description">공유 설명</Label>
      <Textarea id="guide-share-description" maxLength={500} value={card.description}
        onChange={event => { setCard({ ...card, description: event.target.value }); controls.current?.changed(); }} />
    </div>
  </aside>;

  return <main className="@container mx-auto w-full max-w-7xl space-y-5 px-4 py-6 sm:px-8">
    <header className="flex flex-wrap items-center gap-3">
      <Button variant="ghost" size="icon" asChild><Link href="/services/guide-pages" aria-label="안내 문서 목록"><ArrowLeft /></Link></Button>
      <h1 className="text-2xl font-semibold">안내 문서 편집</h1>
      <div className="ml-auto">
      {version > 0 ? <PublicInputShareDialog {...share} triggerLabel="외부 공개" dialogTitle="안내 문서 외부 공개" addressLabel="공개 주소"
        endpoint={`/api/guide-pages/${id}/share`} publicPath="/public/guide-pages" description="공개 링크로 마지막으로 저장한 안내 문서를 읽을 수 있습니다." />
        : <Button disabled title="안내 문서를 저장한 후 공개할 수 있습니다.">외부 공개</Button>}
      </div>
    </header>
    {mode === "html"
      ? <HtmlGuideEditor initialTitle={page?.title ?? ""} initialHtml={page?.html ?? ""} cardDirty={dirty}
          save={(title, html) => save(title, { mode: "html", html })}>{shareCardPanel}</HtmlGuideEditor>
      : <ProductionEditor key={id} mode="guide" content={page?.content ?? []}
          id={id} title={page?.title ?? ""} cardDirty={dirty} controls={controls}
          save={(title, content) => save(title, { mode: "rich", content })}>
          {shareCardPanel}
        </ProductionEditor>}
  </main>;
}
