"use client";
import { Extension, Node as TiptapNode, type Editor, type JSONContent } from "@tiptap/core";
import ImageExtension from "@tiptap/extension-image";
import Highlight from "@tiptap/extension-highlight";
import LinkExtension from "@tiptap/extension-link";
import Placeholder from "@tiptap/extension-placeholder";
import TaskItem from "@tiptap/extension-task-item";
import TaskList from "@tiptap/extension-task-list";
import { TableKit } from "@tiptap/extension-table";
import TextAlign from "@tiptap/extension-text-align";
import { FontSize, LineHeight, TextStyle } from "@tiptap/extension-text-style";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Plugin, TextSelection } from "@tiptap/pm/state";
import { closeHistory } from "@tiptap/pm/history";
import { Fragment, Slice } from "@tiptap/pm/model";
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Bold,
  Check,
  Columns3,
  Eye,
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  ListChecks,
  Loader2,
  LockKeyhole,
  Megaphone,
  Pilcrow,
  Quote,
  Redo2,
  Rows3,
  Save,
  Strikethrough,
  StickyNote,
  Table2,
  Trash2,
  Underline,
  Undo2,
  Unlink,
} from "lucide-react";
import { DocumentRenderer } from "@/components/course-documents/document-renderer";
import { EditableGuideImage, GuidePhotos } from "@/components/guide-pages/editable-photo";
import { stageGuideClipboardHtml } from "@/lib/guide-pages/clipboard-images";
import { GuideLinkPreview, pasteGuideLink, refreshSavedGuidePreviews } from "@/components/guide-pages/link-preview-extension";
import { Callout } from "@/components/course-documents/callout-extension";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  blocksToRichTextDocument,
  richTextCharacterCount,
  richTextDocumentToBlocks,
  repairCourseDocumentCallouts,
} from "@/lib/course-documents/rich-text";
import { normalizeNotionCalloutNodes, normalizeRichTextPasteHtml, notionCalloutPasteDocument, plainTextLines } from "@/lib/course-documents/rich-text-paste";
import { indentSelectionWithThreeSpaces } from "@/lib/course-documents/tab-indent";
import { documentImageUrls, uploadDraftImages } from "@/lib/course-documents/draft-images";
import { validateCourseDocumentImageFile } from "@/lib/course-documents/image-file";
import type {
  CourseDocumentBlock,
  CourseDocumentDetail,
  CourseDocumentStatus,
  RichTextNode,
} from "@/lib/course-documents/types";
import { cn } from "@/lib/utils";
import { PdfImportDialog } from "./pdf-import-dialog";
import { toast, ToastNotice } from "@/components/ui/toast";

type Props = {
  children?: ReactNode;
  mode: "admin" | "external" | "contract" | "guide";
  guide?: {
    id: string; title: string; shareCardDirty?: boolean;
    save: (title: string, content: CourseDocumentBlock[]) => Promise<void>;
    uploadImage?: (file: File) => Promise<string>;
    compactTitle?: boolean;
    onDirtyChange?: (dirty: boolean) => void;
  };
  courseId?: string;
  courseName: string;
  accessToken?: string;
  document?: CourseDocumentDetail;
  fixedTitle?: boolean;
  fixedTitleText?: string;
  initialContent?: CourseDocumentBlock[];
  onSaveContent?: (content: CourseDocumentBlock[], options?: { auto: boolean }) => Promise<void>;
  allowSaveWhenClean?: boolean;
  initialPreview?: boolean;
  autoSaveIntervalMs?: number;
  onExitAfterSave?: () => void;
  saveRequest?: number;
  onSavingChange?: (saving: boolean) => void;
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const FONT_SIZE_OPTIONS = [12, 14, 16, 18, 20, 24, 28, 32, 40, 48] as const;
const LINE_HEIGHT_OPTIONS = [
  { value: "1.2", label: "좁게 1.2" },
  { value: "1.5", label: "보통 1.5" },
  { value: "1.8", label: "넓게 1.8" },
  { value: "2", label: "아주 넓게 2.0" },
] as const;
const TOP_LEVEL_BLOCKS = [
  "paragraph",
  "heading",
  "bulletList",
  "orderedList",
  "taskList",
  "blockquote",
  "callout",
  "codeBlock",
  "horizontalRule",
  "image",
  "table",
  "buttonLink",
  "linkPreview",
];

const BlockIdentity = Extension.create({
  name: "blockIdentity",
  addGlobalAttributes() {
    return [{
      types: TOP_LEVEL_BLOCKS,
      attributes: {
        sourceJobId: { default: null, rendered: false },
        sourcePage: { default: null, rendered: false },
        sourceBbox: { default: null, rendered: false },
        sourceConfidence: { default: null, rendered: false },
        extractionMethod: { default: null, rendered: false },
        userEdited: { default: false, rendered: false },
        blockId: {
          default: null,
          parseHTML: (element) => element.getAttribute("data-block-id"),
          renderHTML: (attributes) => attributes.blockId ? { "data-block-id": attributes.blockId } : {},
        },
      },
    }];
  },
  addProseMirrorPlugins() {
    return [new Plugin({
      appendTransaction: (_transactions, oldState, newState) => {
        const seen = new Set<string>();
        const previousBlocks = new Map<string, typeof newState.doc>();
        oldState.doc.forEach((node) => {
          if (typeof node.attrs.blockId === "string") previousBlocks.set(node.attrs.blockId, node);
        });
        const transaction = newState.tr;
        let changed = false;
        newState.doc.forEach((node, offset) => {
          const candidate = node.attrs.blockId;
          if (typeof candidate === "string" && UUID_PATTERN.test(candidate) && !seen.has(candidate)) {
            seen.add(candidate);
            if (node.attrs.sourceJobId && !node.attrs.userEdited) {
              const previous = previousBlocks.get(candidate);
              if (previous && !previous.eq(node)) {
                transaction.setNodeMarkup(offset, undefined, { ...node.attrs, userEdited: true }, node.marks);
                changed = true;
              }
            }
            return;
          }
          const blockId = crypto.randomUUID();
          seen.add(blockId);
          transaction.setNodeMarkup(offset, undefined, { ...node.attrs, blockId }, node.marks);
          changed = true;
        });
        return changed ? transaction : null;
      },
    })];
  },
});

const ThreeSpaceTabIndent = Extension.create({
  name: "threeSpaceTabIndent",
  priority: 1000,
  addKeyboardShortcuts() {
    return {
      Tab: () => indentSelectionWithThreeSpaces(
        this.editor.state,
        (transaction) => this.editor.view.dispatch(transaction),
      ),
    };
  },
});

const ButtonLink = TiptapNode.create({
  name: "buttonLink",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return {
      label: { default: "자세히 보기" },
      url: { default: "" },
    };
  },
  parseHTML() {
    return [{ tag: "div[data-course-document-button]" }];
  },
  renderHTML({ node }) {
    return [
      "div",
      {
        "data-course-document-button": "",
        "data-label": node.attrs.label,
        "data-url": node.attrs.url,
        "data-block-id": node.attrs.blockId,
      },
      ["span", {}, node.attrs.label],
    ];
  },
});

function normalizeExternalUrl(value: string) {
  const normalized = /^https?:\/\//iu.test(value.trim()) ? value.trim() : `https://${value.trim()}`;
  const url = new URL(normalized);
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("http 또는 https 주소를 입력해 주세요.");
  return url.toString();
}

function editorBlocks(editor: Editor) {
  return richTextDocumentToBlocks(editor.getJSON() as { content?: RichTextNode[] });
}

function imageFileFromTransfer(data: DataTransfer | null) {
  if (!data) return null;
  const directFile = Array.from(data.files).find((item) => item.type.startsWith("image/"));
  if (directFile) return directFile;
  for (const item of Array.from(data.items)) {
    if (item.kind !== "file" || !item.type.startsWith("image/")) continue;
    const file = item.getAsFile();
    if (file) return file;
  }
  return null;
}

function ToolbarButton({
  active = false,
  label,
  disabled = false,
  onClick,
  children,
}: {
  active?: boolean;
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Button
      type="button"
      size="icon-sm"
      variant={active ? "secondary" : "ghost"}
      aria-label={label}
      title={label}
      aria-pressed={active}
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

export function CourseDocumentEditor({
  children,
  mode,
  guide,
  courseId,
  courseName,
  accessToken,
  document,
  fixedTitle = false,
  fixedTitleText,
  initialContent,
  onSaveContent,
  allowSaveWhenClean = false,
  initialPreview = false,
  autoSaveIntervalMs,
  onExitAfterSave,
  saveRequest = 0,
  onSavingChange,
}: Props) {
  const initialDocument = useMemo(() => {
    const original = initialContent ?? document?.content ?? [];
    const blocks = repairCourseDocumentCallouts(original);
    return { blocks, repaired: blocks !== original, content: blocksToRichTextDocument(blocks) as JSONContent };
  }, [document?.content, initialContent]);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const editorRef = useRef<Editor | null>(null);
  const pendingLinkPreviews = useRef(new Set<Promise<void>>());
  const draftImages = useRef(new Map<string, File>());
  const lastSavedBlocks = useRef(initialDocument.blocks);
  const saveInProgress = useRef(false);
  const dirtyRef = useRef(initialDocument.repaired);
  const [title, setTitle] = useState(guide?.title ?? document?.title ?? "");
  const editSequence = useRef(0);
  const guideId = guide?.id;
  const [blocks, setBlocks] = useState<CourseDocumentBlock[]>(initialDocument.blocks);
  const [status, setStatus] = useState<CourseDocumentStatus>(document?.status ?? "draft");
  const [leadGateAfterBlockId, setLeadGateAfterBlockId] = useState<string | null>(
    document?.leadGateEnabled ? document.leadGateAfterBlockId : null,
  );
  const [preview, setPreview] = useState(initialPreview);
  const [dirty, setDirty] = useState(initialDocument.repaired);
  const shareCardDirty = Boolean(guide?.shareCardDirty);
  const hasChanges = dirty || shareCardDirty;
  const onDirtyChange = guide?.onDirtyChange;
  useEffect(() => { onDirtyChange?.(hasChanges); }, [hasChanges, onDirtyChange]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selectionRevision, setSelectionRevision] = useState(0);
  const [linkDialogOpen, setLinkDialogOpen] = useState(false);
  const [linkText, setLinkText] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [buttonDialogOpen, setButtonDialogOpen] = useState(false);
  const [buttonLabel, setButtonLabel] = useState("자세히 보기");
  const [buttonUrl, setButtonUrl] = useState("");
  const [gateDialogOpen, setGateDialogOpen] = useState(false);

  const leadGateEnabled = mode === "admin" && Boolean(leadGateAfterBlockId);
  const characterCount = useMemo(() => richTextCharacterCount(blocks), [blocks]);

  function markDirty() {
    editSequence.current++;
    dirtyRef.current = true;
    setDirty(true);
    setNotice("");
  }

  const stageImage = useCallback((file: File) => {
    validateCourseDocumentImageFile(file);
    const src = URL.createObjectURL(file);
    draftImages.current.set(src, file);
    return src;
  }, []);

  useEffect(() => {
    const files = draftImages.current;
    return () => {
      for (const src of files.keys()) URL.revokeObjectURL(src);
      files.clear();
    };
  }, [document?.id, guideId, mode]);

  const insertImage = useCallback((file: File, insertAt?: number) => {
    setError("");
    setNotice("");
    try {
      const activeEditor = editorRef.current;
      if (!activeEditor || activeEditor.isDestroyed) return;
      const chain = activeEditor.chain().focus();
      if (typeof insertAt === "number") chain.setTextSelection(insertAt);
      chain.command(({ tr }) => { closeHistory(tr); return true; }).insertContent({
        type: "image",
        attrs: { src: stageImage(file), alt: file.name.replace(/\.[^.]+$/u, ""), title: null, blockId: crypto.randomUUID() },
      }).run();
      activeEditor.view.dispatch(closeHistory(activeEditor.state.tr));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "이미지를 첨부하지 못했습니다.");
    } finally {
      if (imageInputRef.current) imageInputRef.current.value = "";
    }
  }, [stageImage]);

  async function uploadImage(file: File) {
    if (guide?.uploadImage) return guide.uploadImage(file);
    const formData = new FormData();
    formData.set("file", file);
    let endpoint = `/api/write/${accessToken}/images`;
    if (mode === "admin") {
      if (!courseId) throw new Error("강의 정보를 확인해 주세요.");
      endpoint = "/api/instagram-management/images";
      formData.set("courseId", courseId);
    } else if (mode === "guide") {
      endpoint = `/api/guide-pages/${guideId}/images`;
    } else if (mode === "contract") {
      endpoint = "/api/contracts/images";
    }
    const response = await fetch(endpoint, { method: "POST", body: formData });
    const body = await response.json() as { url?: string; message?: string };
    if (!response.ok || !body.url) throw new Error(body.message ?? "이미지를 업로드하지 못했습니다.");
    return body.url;
  }

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3] }, link: false }),
      LinkExtension.configure({
        openOnClick: false,
        autolink: true,
        linkOnPaste: true,
        defaultProtocol: "https",
        HTMLAttributes: { target: "_blank", rel: "noopener noreferrer" },
      }),
      (mode === "guide" ? EditableGuideImage : ImageExtension).configure({ inline: false, allowBase64: false }),
      TableKit.configure({
        table: { resizable: true, renderWrapper: true, allowTableNodeSelection: true },
      }),
      TaskList,
      TaskItem.configure({
        nested: true,
        // The editable node view does not inherit renderHTML's data-type marker.
        HTMLAttributes: { "data-type": "taskItem" },
      }),
      TextStyle,
      FontSize,
      LineHeight,
      Highlight,
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      Placeholder.configure({ placeholder: mode === "contract" ? "계약서 원문을 입력하거나 붙여넣으세요" : "본문을 입력하거나 이미지를 붙여넣으세요" }),
      ButtonLink,
      ...(mode === "guide" ? [GuideLinkPreview] : []),
      Callout,
      BlockIdentity,
      ThreeSpaceTabIndent,
    ],
    content: initialDocument.content,
    editorProps: {
      attributes: {
        class: cn("course-rich-text-editor", mode === "contract" && "contract-rich-text-editor"),
        "aria-label": mode === "contract" ? "계약서 템플릿 원문" : "문서 본문",
      },
      transformPastedHTML: normalizeRichTextPasteHtml,
      transformPasted: (slice, view, plainText) => {
        if (plainText || !slice.content.size) return slice;
        const original = slice.content.toJSON() as RichTextNode[];
        const normalized = normalizeNotionCalloutNodes(original);
        return normalized === original ? slice : Slice.maxOpen(Fragment.fromArray(
          normalized.map((node) => view.state.schema.nodeFromJSON(node)),
        ));
      },
      clipboardTextParser: (text, context, plainText) => {
        const { schema } = context.doc.type;
        const callouts = plainText ? null : notionCalloutPasteDocument(text);
        const content = callouts
          ? schema.nodeFromJSON(callouts).content
          : Fragment.from(plainTextLines(text).map((line) => (
            schema.nodes.paragraph.create(null, line ? schema.text(line, context.marks()) : undefined)
          )));
        return Slice.maxOpen(content);
      },
      handlePaste: (view, event, slice) => {
        const file = imageFileFromTransfer(event.clipboardData);
        const html = event.clipboardData?.getData("text/html").trim();
        if (mode === "guide" && html && event.clipboardData) {
          try {
            const staged = stageGuideClipboardHtml(html, event.clipboardData, stageImage);
            if (staged) return view.pasteHTML(staged);
          } catch (error) {
            toast(error instanceof Error ? error.message : "사진을 붙여넣지 못했습니다.", { tone: "error" });
            return true;
          }
        }
        if (file && !html) {
          event.preventDefault();
          insertImage(file);
          return true;
        }
        return mode === "guide" && !file && pasteGuideLink(view, event.clipboardData, slice, pendingLinkPreviews.current);
      },
      handleDrop: (view, event) => {
        const file = imageFileFromTransfer(event.dataTransfer);
        if (!file) return false;
        event.preventDefault();
        const position = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
        insertImage(file, position);
        return true;
      },
      handleClick: (view, position, event) => {
        const line = (event.target as HTMLElement | null)?.closest("p, h1, h2, h3, pre");
        if (!line) return false;
        const rect = line.getBoundingClientRect();
        if (event.clientX > rect.left + 28) return false;
        const $position = view.state.doc.resolve(position);
        let depth = $position.depth;
        while (depth > 0 && !$position.node(depth).isTextblock) depth -= 1;
        if (!depth) return false;
        view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, $position.start(depth), $position.end(depth))));
        return true;
      },
    },
    onCreate: ({ editor: createdEditor }) => {
      editorRef.current = createdEditor;
      if (mode === "guide") refreshSavedGuidePreviews(createdEditor.view, pendingLinkPreviews.current);
    },
    onUpdate: ({ editor: updatedEditor, transaction }) => {
      const nextBlocks = editorBlocks(updatedEditor);
      setBlocks(nextBlocks);
      setLeadGateAfterBlockId((current) => {
        if (!current) return null;
        const index = nextBlocks.findIndex((block) => block.id === current);
        return index >= 0 && index < nextBlocks.length - 1 ? current : null;
      });
      if (!transaction.getMeta("guideLinkMetadata")) markDirty();
    },
    onSelectionUpdate: () => setSelectionRevision((value) => value + 1),
    onDestroy: () => {
      editorRef.current = null;
    },
  }, [document?.id, guideId, mode, insertImage]);

  useEffect(() => {
    if (!dirty && !shareCardDirty) return;
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      if (!dirtyRef.current && !shareCardDirty) return;
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, [dirty, shareCardDirty]);

  function changeTitle(value: string) {
    setTitle(value);
    markDirty();
  }

  function openLinkDialog() {
    if (!editor) return;
    const { from, to, empty } = editor.state.selection;
    setLinkText(empty ? "" : editor.state.doc.textBetween(from, to, " "));
    const attrs = editor.getAttributes("link");
    setLinkUrl(typeof attrs.href === "string" ? attrs.href : "");
    setLinkDialogOpen(true);
  }

  function applyLink() {
    if (!editor) return;
    try {
      const href = normalizeExternalUrl(linkUrl);
      if (editor.state.selection.empty) {
        if (!linkText.trim()) throw new Error("링크 문구를 입력해 주세요.");
        editor.chain().focus().insertContent({
          type: "text",
          text: linkText.trim(),
          marks: [{ type: "link", attrs: { href, target: "_blank", rel: "noopener noreferrer" } }],
        }).run();
      } else {
        editor.chain().focus().extendMarkRange("link").setLink({ href }).run();
      }
      setLinkDialogOpen(false);
      setError("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "링크 주소를 확인해 주세요.");
    }
  }

  function removeLink() {
    editor?.chain().focus().extendMarkRange("link").unsetLink().run();
    setLinkDialogOpen(false);
  }

  function insertChecklistItem() {
    if (!editor) return;
    if (editor.isActive("taskItem")) {
      editor.chain().focus().splitListItem("taskItem").run();
      return;
    }
    editor.chain().focus().insertContent({
      type: "taskList",
      attrs: { blockId: crypto.randomUUID() },
      content: [{
        type: "taskItem",
        attrs: { checked: false },
        content: [{ type: "paragraph" }],
      }],
    }).run();
  }

  function openButtonDialog() {
    const attrs = editor?.getAttributes("buttonLink");
    setButtonLabel(typeof attrs?.label === "string" ? attrs.label : "자세히 보기");
    setButtonUrl(typeof attrs?.url === "string" ? attrs.url : "");
    setButtonDialogOpen(true);
  }

  function applyButtonLink() {
    if (!editor) return;
    try {
      if (!buttonLabel.trim()) throw new Error("버튼 문구를 입력해 주세요.");
      const url = normalizeExternalUrl(buttonUrl);
      if (editor.isActive("buttonLink")) {
        editor.chain().focus().updateAttributes("buttonLink", { label: buttonLabel.trim(), url }).run();
      } else {
        editor.chain().focus().insertContent([
          { type: "buttonLink", attrs: { label: buttonLabel.trim(), url, blockId: crypto.randomUUID() } },
          { type: "paragraph", attrs: { blockId: crypto.randomUUID() } },
        ]).run();
      }
      setButtonDialogOpen(false);
      setError("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "버튼 정보를 확인해 주세요.");
    }
  }

  async function save(auto = false, exitAfterSave = false) {
    if (saveInProgress.current) return;
    saveInProgress.current = true;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      if (mode !== "contract" && !title.trim()) throw new Error("문서 제목을 입력해 주세요.");
      const sequence = editSequence.current;
      if (mode === "guide") await Promise.all(pendingLinkPreviews.current);
      let draft = editor ? editorBlocks(editor) : blocks;
      if (!draft.length && documentImageUrls(lastSavedBlocks.current).size) {
        draft = [{ id: crypto.randomUUID(), type: "paragraph", content: "" }];
      }
      if (!draft.length) throw new Error(mode === "contract" ? "계약서 원문을 입력해 주세요." : "문서 본문을 입력해 주세요.");
      const { blocks: normalizedBlocks, uploads } = await uploadDraftImages(draft, draftImages.current, uploadImage);

      function finishSave() {
        lastSavedBlocks.current = normalizedBlocks;
        if (editor && !editor.isDestroyed && uploads.size) {
          const tr = editor.state.tr;
          tr.doc.descendants((node, pos) => {
            if (node.type.name !== "image") return;
            const src = uploads.get(node.attrs.src);
            if (src) tr.setNodeMarkup(pos, undefined, { ...node.attrs, src });
          });
          if (tr.docChanged) {
            editor.view.dispatch(tr.setMeta("addToHistory", false).setMeta("preventUpdate", true));
            setBlocks(editorBlocks(editor));
          }
        }
        if (sequence === editSequence.current) {
          dirtyRef.current = false;
          setDirty(false);
        }
      }

      if (mode === "guide" && guide) {
        await guide.save(title.trim(), normalizedBlocks);
        finishSave();
        toast("저장했습니다.");
        if (sequence === editSequence.current) onExitAfterSave?.();
        return;
      }
      if (mode === "contract") {
        if (!onSaveContent) throw new Error("계약서 템플릿 저장 기능을 준비하지 못했습니다.");
        await onSaveContent(normalizedBlocks, { auto });
        finishSave();
        setNotice("저장했습니다.");
        if (exitAfterSave && sequence === editSequence.current) onExitAfterSave?.();
        return;
      }
      const gateIndex = normalizedBlocks.findIndex((block) => block.id === leadGateAfterBlockId);
      const normalizedLeadGateAfterBlockId = gateIndex >= 0 && gateIndex < normalizedBlocks.length - 1
        ? leadGateAfterBlockId
        : null;
      const endpoint = mode === "admin" ? "/api/instagram-management" : `/api/write/${accessToken}`;
      const method = mode === "admin" || document ? (mode === "admin" ? "POST" : "PATCH") : "POST";
      const payload = mode === "admin"
        ? {
            action: "save-document",
            documentId: document?.id,
            document: {
              title,
              content: normalizedBlocks,
              status,
              leadGateEnabled: Boolean(normalizedLeadGateAfterBlockId),
              leadGateAfterBlockId: normalizedLeadGateAfterBlockId,
            },
          }
        : { documentId: document?.id, title, content: normalizedBlocks };
      const response = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await response.json() as { id?: string; message?: string };
      if (!response.ok) throw new Error(body.message ?? "문서를 저장하지 못했습니다.");
      finishSave();
      if (sequence === editSequence.current) setLeadGateAfterBlockId(normalizedLeadGateAfterBlockId);
      setNotice("저장했습니다.");
      if (!document && body.id && mode === "external") window.location.replace(`/write/${accessToken}/${body.id}`);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "문서를 저장하지 못했습니다.";
      if (mode === "guide") toast(message, { tone: "error" });
      else setError(message);
    } finally {
      saveInProgress.current = false;
      setSaving(false);
    }
  }

  const requestedSave = useEffectEvent((auto = false) => { void save(auto); });

  useEffect(() => {
    if (!autoSaveIntervalMs || mode !== "contract") return;
    const timer = window.setInterval(() => {
      if (dirtyRef.current) requestedSave(true);
    }, autoSaveIntervalMs);
    return () => window.clearInterval(timer);
  }, [autoSaveIntervalMs, mode]);

  useEffect(() => {
    onSavingChange?.(saving);
  }, [onSavingChange, saving]);

  useEffect(() => {
    if (saveRequest <= 0) return;
    const timer = window.setTimeout(() => requestedSave(), 0);
    return () => window.clearTimeout(timer);
  }, [saveRequest]);

  const currentBlockStyle = editor?.isActive("heading", { level: 1 })
    ? "heading1"
    : editor?.isActive("heading", { level: 2 })
      ? "heading2"
      : editor?.isActive("heading", { level: 3 })
        ? "heading3"
        : "paragraph";
  const currentFontSize = typeof editor?.getAttributes("textStyle").fontSize === "string"
    ? editor.getAttributes("textStyle").fontSize
    : "default";
  const currentLineHeight = typeof editor?.getAttributes("textStyle").lineHeight === "string"
    ? editor.getAttributes("textStyle").lineHeight
    : "default";
  const displayTitle = fixedTitleText?.trim() || title;
  void selectionRevision;

  return (
    <div
      className={cn(mode === "contract" ? "flex min-h-0 flex-1 flex-col" : "space-y-4")}
      onKeyDown={(event) => {
        if (event.key === "Escape" && mode === "contract") {
          event.preventDefault();
          event.stopPropagation();
          if (!window.confirm("저장한 뒤 템플릿 편집을 종료할까요?")) return;
          void save(false, true);
          return;
        }
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
          event.preventDefault();
          void save();
        }
      }}
    >
      <header
        className={cn(
          mode === "contract" ? "overflow-hidden" : "overflow-hidden border",
          mode === "contract"
            ? "relative shrink-0 rounded-none border-x-0 bg-background shadow-none"
            : "sticky top-0 z-20 rounded-xl bg-background/95 shadow-sm backdrop-blur",
        )}
      >
        <div className={cn("flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 sm:px-4", mode === "contract" && "hidden")}>
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="truncate text-sm font-semibold">{courseName}</span>
            <span className="h-4 w-px bg-border" />
            <span className={cn("flex items-center gap-1.5 text-xs", hasChanges ? "text-amber-700" : "text-muted-foreground")}>
              {hasChanges ? <span className="size-1.5 rounded-full bg-amber-500" /> : <Check className="size-3.5" />}
              {hasChanges ? "저장 안 됨" : "저장됨"}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {document && !preview ? <PdfImportDialog documentId={document.id} accessToken={mode === "external" ? accessToken : undefined} onInsert={(nodes) => {
              if (!editor) throw new Error("편집기를 준비하고 있습니다. 잠시 후 다시 시도해 주세요.");
              if (editorBlocks(editor).length + nodes.length > 500) throw new Error("본문에는 최대 500개 문단을 저장할 수 있습니다. PDF를 나누어 주세요.");
              editor.chain().focus().insertContentAt(editor.state.doc.content.size, nodes as JSONContent[]).run();
              setNotice("PDF 내용을 본문 끝에 추가했습니다. 검토한 뒤 저장해 주세요.");
            }} /> : null}
            <Button type="button" size="sm" variant="ghost" onClick={() => setPreview((value) => !value)}><Eye />{preview ? "편집" : "미리보기"}</Button>
            <Button type="button" size="sm" onClick={() => void save()} disabled={saving || (!allowSaveWhenClean && !dirty && (Boolean(document) || mode === "contract"))}>{saving ? <Loader2 className="animate-spin" /> : <Save />}{saving ? "저장 중" : "저장"}</Button>
          </div>
        </div>

        {!preview ? (
          <>
          <div className={mode === "contract" ? "flex items-center gap-1 overflow-x-auto px-2 py-1.5" : ""}>
          <div className={mode === "contract" ? "contents" : "flex flex-nowrap items-center gap-1 overflow-x-auto border-t px-2 py-1.5"}>
            <Select
              value={currentBlockStyle}
              onValueChange={(value) => {
                if (!editor) return;
                if (value === "heading1") editor.chain().focus().toggleHeading({ level: 1 }).run();
                else if (value === "heading2") editor.chain().focus().toggleHeading({ level: 2 }).run();
                else if (value === "heading3") editor.chain().focus().toggleHeading({ level: 3 }).run();
                else editor.chain().focus().setParagraph().run();
              }}
            >
              <SelectTrigger className="h-8 w-[7.25rem] border-0 bg-transparent shadow-none"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="paragraph"><span className="flex items-center gap-2"><Pilcrow className="size-4" />본문</span></SelectItem>
                <SelectItem value="heading1"><span className="flex items-center gap-2"><Heading1 className="size-4" />큰 제목</span></SelectItem>
                <SelectItem value="heading2"><span className="flex items-center gap-2"><Heading2 className="size-4" />작은 제목</span></SelectItem>
                <SelectItem value="heading3"><span className="flex items-center gap-2"><Heading3 className="size-4" />소제목</span></SelectItem>
              </SelectContent>
            </Select>
            <span className="mx-1 h-5 w-px shrink-0 bg-border" />
            <Select
              value={currentFontSize}
              onValueChange={(value) => {
                if (!editor) return;
                if (value === "default") editor.chain().focus().unsetFontSize().run();
                else editor.chain().focus().setFontSize(value).run();
              }}
            >
              <SelectTrigger className="h-8 w-[6.25rem] border-0 bg-transparent shadow-none" aria-label="글자 크기"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="default">기본 크기</SelectItem>
                {FONT_SIZE_OPTIONS.map((size) => <SelectItem key={size} value={`${size}px`}>{size}px</SelectItem>)}
              </SelectContent>
            </Select>
            <Select
              value={currentLineHeight}
              onValueChange={(value) => {
                if (!editor) return;
                if (value === "default") editor.chain().focus().unsetLineHeight().run();
                else editor.chain().focus().setLineHeight(value).run();
              }}
            >
              <SelectTrigger className="h-8 w-[6.25rem] border-0 bg-transparent shadow-none" aria-label="행간"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="default">기본 행간</SelectItem>
                {LINE_HEIGHT_OPTIONS.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
              </SelectContent>
            </Select>
            <span className="mx-1 h-5 w-px shrink-0 bg-border" />
            <ToolbarButton label="굵게" active={Boolean(editor?.isActive("bold"))} onClick={() => editor?.chain().focus().toggleBold().run()}><Bold /></ToolbarButton>
            <ToolbarButton label="기울임" active={Boolean(editor?.isActive("italic"))} onClick={() => editor?.chain().focus().toggleItalic().run()}><Italic /></ToolbarButton>
            <ToolbarButton label="밑줄" active={Boolean(editor?.isActive("underline"))} onClick={() => editor?.chain().focus().toggleUnderline().run()}><Underline /></ToolbarButton>
            <ToolbarButton label="취소선" active={Boolean(editor?.isActive("strike"))} onClick={() => editor?.chain().focus().toggleStrike().run()}><Strikethrough /></ToolbarButton>
            <ToolbarButton label="형광펜" active={Boolean(editor?.isActive("highlight"))} onClick={() => editor?.chain().focus().toggleHighlight().run()}><Highlighter /></ToolbarButton>
            <ToolbarButton label="링크" active={Boolean(editor?.isActive("link"))} onClick={openLinkDialog}><Link2 /></ToolbarButton>
            <span className="mx-1 h-5 w-px shrink-0 bg-border" />
          </div>
          <div className={mode === "contract" ? "contents" : "flex flex-nowrap items-center gap-1 overflow-x-auto border-t px-2 py-1.5"}>
            <ToolbarButton label="왼쪽 정렬" active={Boolean(editor && !editor.isActive({ textAlign: "center" }) && !editor.isActive({ textAlign: "right" }) && !editor.isActive({ textAlign: "justify" }))} onClick={() => editor?.chain().focus().setTextAlign("left").run()}><AlignLeft /></ToolbarButton>
            <ToolbarButton label="가운데 정렬" active={Boolean(editor?.isActive({ textAlign: "center" }))} onClick={() => editor?.chain().focus().setTextAlign("center").run()}><AlignCenter /></ToolbarButton>
            <ToolbarButton label="오른쪽 정렬" active={Boolean(editor?.isActive({ textAlign: "right" }))} onClick={() => editor?.chain().focus().setTextAlign("right").run()}><AlignRight /></ToolbarButton>
            <ToolbarButton label="양쪽 정렬" active={Boolean(editor?.isActive({ textAlign: "justify" }))} onClick={() => editor?.chain().focus().setTextAlign("justify").run()}><AlignJustify /></ToolbarButton>
            <span className="mx-1 h-5 w-px shrink-0 bg-border" />
            <ToolbarButton label="글머리 목록" active={Boolean(editor?.isActive("bulletList"))} onClick={() => editor?.chain().focus().toggleBulletList().run()}><List /></ToolbarButton>
            <ToolbarButton label="번호 목록" active={Boolean(editor?.isActive("orderedList"))} onClick={() => editor?.chain().focus().toggleOrderedList().run()}><ListOrdered /></ToolbarButton>
            <Button
              type="button"
              size="sm"
              variant={editor?.isActive("taskList") ? "secondary" : "ghost"}
              aria-label="체크 항목 넣기"
              title="체크 항목 넣기"
              onMouseDown={(event) => event.preventDefault()}
              onClick={insertChecklistItem}
            >
              <ListChecks />체크 항목
            </Button>
            <ToolbarButton label="인용문" active={Boolean(editor?.isActive("blockquote"))} onClick={() => editor?.chain().focus().toggleBlockquote().run()}><Quote /></ToolbarButton>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" size="sm" variant={editor?.isActive("callout") ? "secondary" : "ghost"} onMouseDown={(event) => event.preventDefault()}><StickyNote />콜아웃</Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuItem onSelect={() => editor?.chain().focus().toggleWrap("callout").run()}>{editor?.isActive("callout") ? "콜아웃 해제" : "콜아웃 넣기"}</DropdownMenuItem>
                {editor?.isActive("callout") ? ["💡", "⚠️", "🔍", "✅", "❌", "📌"].map((icon) => (
                  <DropdownMenuItem key={icon} onSelect={() => editor?.chain().focus().updateAttributes("callout", { icon }).run()}>{icon} 아이콘</DropdownMenuItem>
                )) : null}
              </DropdownMenuContent>
            </DropdownMenu>
            <span className="mx-1 h-5 w-px shrink-0 bg-border" />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  size="icon-sm"
                  variant={editor?.isActive("table") ? "secondary" : "ghost"}
                  aria-label="표"
                  title="표"
                >
                  <Table2 />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-48">
                <DropdownMenuItem
                  disabled={Boolean(editor?.isActive("table"))}
                  onSelect={() => editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}
                >
                  <Table2 />3×3 표 넣기
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem disabled={!editor?.isActive("table")} onSelect={() => editor?.chain().focus().addRowAfter().run()}><Rows3 />아래 행 추가</DropdownMenuItem>
                <DropdownMenuItem disabled={!editor?.isActive("table")} onSelect={() => editor?.chain().focus().addColumnAfter().run()}><Columns3 />오른쪽 열 추가</DropdownMenuItem>
                <DropdownMenuItem disabled={!editor?.isActive("table")} onSelect={() => editor?.chain().focus().toggleHeaderRow().run()}><Rows3 />헤더 행 전환</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem disabled={!editor?.isActive("table")} onSelect={() => editor?.chain().focus().deleteRow().run()}><Trash2 />현재 행 삭제</DropdownMenuItem>
                <DropdownMenuItem disabled={!editor?.isActive("table")} onSelect={() => editor?.chain().focus().deleteColumn().run()}><Trash2 />현재 열 삭제</DropdownMenuItem>
                <DropdownMenuItem variant="destructive" disabled={!editor?.isActive("table")} onSelect={() => editor?.chain().focus().deleteTable().run()}><Trash2 />표 삭제</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <input
              ref={imageInputRef}
              className="hidden"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) insertImage(file);
              }}
            />
            <ToolbarButton label="이미지 넣기" onClick={() => imageInputRef.current?.click()}><ImagePlus /></ToolbarButton>
            <ToolbarButton label="버튼 넣기" active={Boolean(editor?.isActive("buttonLink"))} onClick={openButtonDialog}><Megaphone /></ToolbarButton>
            <span className="mx-1 h-5 w-px shrink-0 bg-border" />
            <ToolbarButton label="실행 취소" disabled={!editor?.can().undo()} onClick={() => editor?.chain().focus().undo().run()}><Undo2 /></ToolbarButton>
            <ToolbarButton label="다시 실행" disabled={!editor?.can().redo()} onClick={() => editor?.chain().focus().redo().run()}><Redo2 /></ToolbarButton>
          </div>
          </div>
          </>
        ) : null}
      </header>

      {error ? <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert> : null}
      <ToastNotice message={notice} onDismiss={() => setNotice("")} />

      <div className={cn("grid items-start gap-5", mode === "contract" ? "min-h-0 flex-1" : mode !== "guide" && "xl:grid-cols-[minmax(0,1fr)_15rem]",
        mode === "guide" && children && "@min-[46rem]:grid-cols-[minmax(0,1fr)_18rem]")}>
        <section className={cn("min-w-0 overflow-hidden rounded-xl border bg-background shadow-sm", mode === "contract" ? "flex h-full min-h-0 flex-col" : "min-h-[46rem]")}>
          <div className={cn(mode === "contract" && "min-h-0 flex-1 overflow-y-auto")}>
          {preview ? (
            <div className="mx-auto w-full max-w-3xl px-6 py-12 sm:px-12">
              {mode !== "contract" ? <h1 className="mb-10 whitespace-pre-wrap break-words text-4xl font-bold tracking-tight text-balance sm:text-5xl">{displayTitle || "제목 없음"}</h1> : null}
              <DocumentRenderer blocks={blocks} variant={mode === "contract" ? "contract" : "default"} editorPreview />
            </div>
          ) : (
            <div className={cn("mx-auto w-full", mode === "contract" ? "max-w-3xl px-6 py-12 sm:px-12" : "max-w-none px-6 py-10 sm:px-12 lg:px-16 lg:py-14")}>
              {mode === "contract" ? null : fixedTitle ? (
                <h1 className="py-2 whitespace-pre-wrap break-words text-4xl font-bold tracking-tight text-balance sm:text-5xl">{displayTitle}</h1>
              ) : mode === "guide" ? (
                <textarea rows={1} value={title} maxLength={200} autoFocus={!title} placeholder="문서 제목" aria-label="문서 제목"
                  onChange={event => changeTitle(event.target.value.replace(/[\r\n]+/gu, " "))}
                  onKeyDown={event => {
                    if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                      event.preventDefault();
                      editor?.commands.focus("start");
                    }
                  }}
                  className={cn("block field-sizing-content max-h-[55dvh] w-full min-w-0 resize-none bg-transparent py-2 leading-[1.12] font-bold tracking-tight wrap-anywhere outline-none placeholder:text-muted-foreground/45",
                    guide?.compactTitle ? "text-3xl sm:text-4xl" : "text-[11.25rem] sm:text-[15rem] md:text-[4.375rem]")}
                />
              ) : (
                <Input
                  value={title}
                  maxLength={200}
                  autoFocus={!document}
                  onChange={(event) => changeTitle(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter") return;
                    event.preventDefault();
                    editor?.commands.focus("start");
                  }}
                  placeholder="문서 제목"
                  aria-label="문서 제목"
                  className="h-auto rounded-none border-0 bg-transparent px-0 py-2 text-4xl font-bold tracking-tight shadow-none placeholder:text-muted-foreground/45 focus-visible:border-transparent focus-visible:ring-0 sm:text-5xl dark:bg-transparent"
                />
              )}
              {mode === "guide" && guideId
                ? <GuidePhotos guideId={guideId} stageImage={stageImage}><EditorContent editor={editor} className="mt-8" /></GuidePhotos>
                : <EditorContent editor={editor} className={mode === "contract" ? "" : "mt-8"} />}
            </div>
          )}
          </div>

          <footer className="flex shrink-0 items-center justify-end border-t px-5 py-3 text-xs text-muted-foreground sm:px-8">
            <span>{characterCount.toLocaleString("ko-KR")}자</span>
          </footer>
        </section>

        {mode !== "contract" && mode !== "guide" ? <aside className="space-y-5 rounded-xl border bg-background p-4 xl:sticky xl:top-28">
          <h2 className="font-semibold">문서 설정</h2>
          {mode === "admin" ? (
            <div className="space-y-2">
              <Label>공개 상태</Label>
              <Select value={status} onValueChange={(value) => { setStatus(value as CourseDocumentStatus); markDirty(); }}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="draft">비공개</SelectItem><SelectItem value="published">공개</SelectItem></SelectContent>
              </Select>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3"><span className="text-sm font-medium">상태</span><Badge variant="secondary">관리자 검수 전</Badge></div>
          )}

          {mode === "admin" ? (
            <div className="space-y-3 border-t pt-4">
              <div className="flex items-center justify-between gap-3"><span className="text-sm font-medium">리드게이트</span><Badge variant={leadGateEnabled ? "default" : "secondary"}>{leadGateEnabled ? "사용" : "사용 안 함"}</Badge></div>
              <Button type="button" variant="outline" className="w-full" disabled={blocks.length < 2} onClick={() => setGateDialogOpen(true)}><LockKeyhole />{leadGateEnabled ? "위치 변경" : "설정"}</Button>
            </div>
          ) : null}

          {document?.slug && status === "published" ? <Button asChild variant="outline" className="w-full"><a href={`/article/${document.slug}`} target="_blank" rel="noopener noreferrer"><Eye />공개 페이지</a></Button> : null}
        </aside> : null}
        {mode === "guide" && children}
      </div>

      <Dialog open={linkDialogOpen} onOpenChange={setLinkDialogOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>링크</DialogTitle><DialogDescription className="sr-only">선택한 텍스트에 링크를 적용합니다.</DialogDescription></DialogHeader>
          <div className="space-y-4 py-2">
            {editor?.state.selection.empty ? <div className="space-y-2"><Label htmlFor="document-link-text">링크 문구</Label><Input id="document-link-text" value={linkText} onChange={(event) => setLinkText(event.target.value)} /></div> : null}
            <div className="space-y-2"><Label htmlFor="document-link-url">주소</Label><Input id="document-link-url" type="url" autoFocus value={linkUrl} onChange={(event) => setLinkUrl(event.target.value)} placeholder="https://" onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); applyLink(); } }} /></div>
          </div>
          <DialogFooter>
            <DialogClose asChild><Button variant="outline">취소</Button></DialogClose>
            {editor?.isActive("link") ? <Button type="button" variant="ghost" onClick={removeLink}><Unlink />링크 해제</Button> : null}
            <Button type="button" onClick={applyLink}>적용</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={buttonDialogOpen} onOpenChange={setButtonDialogOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>버튼</DialogTitle><DialogDescription className="sr-only">문서에 표시할 버튼을 설정합니다.</DialogDescription></DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2"><Label htmlFor="document-button-label">버튼 문구</Label><Input id="document-button-label" value={buttonLabel} onChange={(event) => setButtonLabel(event.target.value)} /></div>
            <div className="space-y-2"><Label htmlFor="document-button-url">주소</Label><Input id="document-button-url" type="url" value={buttonUrl} onChange={(event) => setButtonUrl(event.target.value)} placeholder="https://" onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); applyButtonLink(); } }} /></div>
          </div>
          <DialogFooter><DialogClose asChild><Button variant="outline">취소</Button></DialogClose><Button type="button" onClick={applyButtonLink}>적용</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={gateDialogOpen} onOpenChange={setGateDialogOpen}>
        <DialogContent className="flex max-h-[88dvh] flex-col overflow-hidden sm:max-w-3xl">
          <DialogHeader className="shrink-0"><DialogTitle>리드게이트 위치</DialogTitle><DialogDescription className="sr-only">공개할 내용과 정보 입력 후 공개할 내용의 경계를 선택합니다.</DialogDescription></DialogHeader>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-xl border bg-background px-5 py-6 sm:px-8">
            <h1 className="mb-8 text-3xl font-bold tracking-tight text-balance">{title || "제목 없음"}</h1>
            {blocks.map((block, index) => (
              <div key={block.id}>
                <DocumentRenderer blocks={[block]} />
                {index < blocks.length - 1 ? (
                  <button
                    type="button"
                    className={cn(
                      "group my-5 flex w-full items-center gap-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      leadGateAfterBlockId === block.id ? "text-primary" : "text-muted-foreground/55 hover:text-foreground",
                    )}
                    onClick={() => {
                      setLeadGateAfterBlockId(block.id);
                      markDirty();
                    }}
                  >
                    <span className="h-px flex-1 bg-current/30" />
                    <LockKeyhole className="size-3.5" />
                    {leadGateAfterBlockId === block.id ? "리드게이트 위치" : "여기에 리드게이트 설정"}
                    <span className="h-px flex-1 bg-current/30" />
                  </button>
                ) : null}
              </div>
            ))}
          </div>
          <DialogFooter className="shrink-0">
            {leadGateAfterBlockId ? <Button type="button" variant="ghost" onClick={() => { setLeadGateAfterBlockId(null); markDirty(); }}>리드게이트 해제</Button> : null}
            <DialogClose asChild><Button>완료</Button></DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
