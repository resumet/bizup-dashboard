"use client";

import dynamic from "next/dynamic";
import { useState, type ReactNode, type RefObject } from "react";
import type {
  CourseDocumentBlock,
  CourseDocumentDetail,
} from "@/lib/course-documents/types";
import type { Reading } from "@/lib/warmup/model";
import type { Controls } from "@/features/document-editor-v2/editor";
import {
  adminWriter,
  campaignWriter,
  contractWriter,
  externalWriter,
  guideWriter,
  rollout,
  uploader,
} from "@/features/document-editor-v2/adapters";
import { DocumentRenderer } from "./document-renderer";

const loading = () => (
    <p className="p-5" role="status">
      편집기를 여는 중…
    </p>
  );
const Editor = dynamic(
  () =>
    import("@/features/document-editor-v2/editor").then(
      (m) => m.DocumentEditor,
    ),
  { ssr: false, loading },
);
const Legacy = dynamic(
  () => import("./document-editor").then((m) => m.CourseDocumentEditor),
  { ssr: false, loading },
);

type Props =
  | {
      mode: "campaign";
      course: string;
      article: Reading;
      readings: Reading[];
      save: (rows: Reading[]) => Promise<void>;
      onSaved: () => void;
      onDirty: (v: boolean) => void;
      onBusy: (v: boolean) => void;
    }
  | {
      mode: "guide";
      id: string;
      title: string;
      content: CourseDocumentBlock[];
      cardDirty: boolean;
      save: (title: string, content: CourseDocumentBlock[]) => Promise<void>;
      children: ReactNode;
      controls: RefObject<Controls | null>;
    }
  | {
      mode: "contract";
      id: string;
      name: string;
      content: CourseDocumentBlock[];
      save: (content: CourseDocumentBlock[], auto: boolean) => Promise<void>;
      onBusy: (busy: boolean) => void;
      onExit: () => void;
      controls: RefObject<Controls | null>;
      saveRequest: number;
    }
  | {
      mode: "admin";
      document: CourseDocumentDetail;
      courseName: string;
      fixedTitle: boolean;
      initialPreview: boolean;
    }
  | {
      mode: "external";
      document: CourseDocumentDetail;
      courseName: string;
      accessToken: string;
      displayTitle: string;
    };

function preview(blocks: CourseDocumentBlock[]) {
  return <DocumentRenderer blocks={blocks} editorPreview />;
}

// Choose once per mounted document. A rollback never rehydrates an open draft.
export function ProductionEditor(p: Props) {
  const [enabled] = useState(() => rollout[p.mode]);
  if (p.mode === "campaign") {
    const { article, readings, save } = p;
    const upload = uploader({ mode: p.mode, course: p.course });
    const write = campaignWriter(article.id, () => readings, save);
    if (!enabled)
      return (
        <Legacy
          mode="guide"
          courseName="캠페인 초안"
          initialContent={article.content}
          onSavingChange={p.onBusy}
          onExitAfterSave={p.onSaved}
          guide={{
            id: article.id,
            title: article.title,
            onDirtyChange: p.onDirty,
            compactTitle: true,
            uploadImage: (file) => upload(file, new AbortController().signal),
            save: (title, content) =>
              write(
                {
                  title,
                  content,
                  status: "draft",
                  auto: false,
                  leadGateAfterBlockId: null,
                },
                new AbortController().signal,
              ),
          }}
        />
      );
    return (
      <Editor
        mode={p.mode}
        documentKey={article.id}
        caption="캠페인 초안"
        title={article.title}
        initial={article.content}
        onDirty={p.onDirty}
        onBusy={p.onBusy}
        onSaved={p.onSaved}
        upload={upload}
        write={write}
        preview={preview}
      />
    );
  }
  if (p.mode === "guide") {
    if (!enabled)
      return (
        <Legacy
          mode="guide"
          courseName="안내 문서"
          initialContent={p.content}
          guide={{
            id: p.id,
            title: p.title,
            shareCardDirty: p.cardDirty,
            save: p.save,
          }}
        >
          {p.children}
        </Legacy>
      );
    return (
      <div className="grid min-w-0 gap-5 @min-[960px]:grid-cols-[minmax(0,1fr)_280px]">
        <div className="flex h-[calc(100dvh-9rem)] min-h-96 min-w-0 flex-col">
          <Editor
            mode={p.mode}
            documentKey={p.id}
            caption="안내 문서"
            title={p.title}
            initial={p.content}
            guideId={p.id}
            controls={p.controls}
            upload={uploader({ mode: p.mode, id: p.id })}
            write={guideWriter(p.save)}
            preview={preview}
          />
        </div>
        <div className="min-w-0">{p.children}</div>
      </div>
    );
  }
  if (p.mode === "contract") {
    if (!enabled)
      return (
        <Legacy
          mode="contract"
          courseName={p.name}
          initialContent={p.content}
          onSaveContent={(content, options) => p.save(content, !!options?.auto)}
          allowSaveWhenClean
          autoSaveIntervalMs={60000}
          onExitAfterSave={p.onExit}
          saveRequest={p.saveRequest}
          onSavingChange={p.onBusy}
        />
      );
    return (
      <Editor
        mode={p.mode}
        documentKey={p.id}
        caption="계약서 템플릿"
        title=""
        initial={p.content}
        upload={uploader({ mode: p.mode })}
        write={contractWriter(p.save)}
        onBusy={p.onBusy}
        allowClean
        autoSaveMs={60000}
        controls={p.controls}
        onExit={p.onExit}
        preview={(blocks) => (
          <DocumentRenderer blocks={blocks} variant="contract" editorPreview />
        )}
      />
    );
  }
  const doc = p.document;
  const admin = p.mode === "admin";
  if (!enabled)
    return (
      <Legacy
        mode={p.mode}
        courseId={doc.courseId}
        courseName={p.courseName}
        document={doc}
        fixedTitle={admin ? p.fixedTitle : true}
        initialPreview={admin && p.initialPreview}
        fixedTitleText={admin ? undefined : p.displayTitle}
        accessToken={admin ? undefined : p.accessToken}
      />
    );
  return (
    <div className="flex h-[calc(100dvh-9rem)] min-h-96 min-w-0 flex-col">
      <Editor
        mode={p.mode}
        documentKey={p.mode + doc.id}
        caption={p.courseName}
        title={doc.title}
        displayTitle={admin ? undefined : p.displayTitle}
        fixedTitle={admin ? p.fixedTitle : true}
        initial={doc.content}
        initialPreview={admin && p.initialPreview}
        status={admin ? doc.status : undefined}
        publicPath={admin ? "/article/" + doc.slug : undefined}
        gate={doc.leadGateEnabled ? doc.leadGateAfterBlockId : null}
        pdf={{
          documentId: doc.id,
          accessToken: admin ? undefined : p.accessToken,
        }}
        upload={uploader(
          admin
            ? { mode: p.mode, course: doc.courseId }
            : { mode: p.mode, token: p.accessToken },
        )}
        write={
          admin
            ? adminWriter(doc.id)
            : externalWriter(p.accessToken, { id: doc.id }).write
        }
        preview={preview}
      />
    </div>
  );
}
