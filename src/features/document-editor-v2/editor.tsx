"use client";
import {
  useEffect,
  useState,
  useRef,
  useImperativeHandle,
  type ReactNode,
  type Ref,
} from "react";
import { getSchema, type JSONContent } from "@tiptap/core";
import { useEditor, EditorContent } from "@tiptap/react";
import { NodeSelection } from "@tiptap/pm/state";
import dynamic from "next/dynamic";
import { Eye, Pencil, Save as Disk } from "lucide-react";
import { toast } from "@/components/ui/toast";
import { type Block, decode, encode, gateValid } from "./codec";
import { extensions } from "./engine";
import { Toolbar, LinkDialog, type Menu } from "./toolbar";
import { Photos } from "./media";
import { paste, refreshCard } from "./clipboard";
import { SaveQueue } from "./session";
import type { Upload, Writer, Save, rollout } from "./adapters";
import "./editor.css";

const Photo = dynamic(() => import("./photo"), { ssr: false });
const Pdf = dynamic(() => import("./pdf"), { ssr: false });
export type Controls = {
  save: () => void;
  preview: () => void;
  append: (nodes: JSONContent[]) => void;
  canExit: () => boolean;
  changed: () => void;
};
type Props = {
  documentKey: string;
  mode: keyof typeof rollout | "test" | "letter";
  caption: string;
  initial: Block[];
  title: string;
  displayTitle?: string;
  publicPath?: string;
  upload: Upload;
  write: Writer;
  restore?: (p: Photos) => Block[];
  preview: (b: Block[]) => ReactNode;
  actions?: (canExit: () => boolean) => ReactNode;
  guideId?: string;
  initialPreview?: boolean;
  imported?: boolean;
  status?: Save["status"];
  gate?: string | null;
  fixedTitle?: boolean;
  allowClean?: boolean;
  autoSaveMs?: number;
  pdf?: { documentId: string; accessToken?: string };
  onDirty?: (dirty: boolean) => void;
  onBusy?: (busy: boolean) => void;
  onSaved?: () => void;
  onExit?: () => void;
  controls?: Ref<Controls>;
};
function warn(message: string) {
  toast(message, { tone: "error" });
}
function problem(e: unknown) {
  return e instanceof TypeError
    ? "연결을 확인한 뒤 다시 시도해 주세요."
    : e instanceof Error
      ? e.message
      : "다시 시도해 주세요.";
}

export function DocumentEditor(props: Props) {
  return <Load key={props.documentKey} {...props} />;
}
function Load(props: Props) {
  const [prepared, setPrepared] = useState<
    ReturnType<typeof prepare> | null | false
  >(null);
  function prepare(photos: Photos) {
    const list = extensions(photos, props.mode === "letter");
    const data = decode(
      props.restore?.(photos) ?? props.initial,
      getSchema(list),
    );
    return { list, data, photos };
  }
  useEffect(() => {
    const photos = new Photos();
    queueMicrotask(() => {
      if (!photos.signal.aborted) {
        try {
          setPrepared(prepare(photos));
        } catch {
          setPrepared(false);
        }
      }
    });
    return () => photos.dispose();
    // Initial values belong to the keyed editor only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (prepared === null) return <p role="status">편집기 준비 중…</p>;
  if (!prepared)
    return (
      <section>
        <p role="alert">
          지원하지 않는 형식이 있어 원본을 읽기 전용으로 표시합니다.
        </p>
        <pre className="whitespace-pre-wrap break-all">
          {JSON.stringify(props.initial, null, 2)}
        </pre>
      </section>
    );
  return <Session {...props} {...prepared} />;
}
function Session(
  p: Props & {
    photos: Photos;
    list: ReturnType<typeof extensions>;
    data: ReturnType<typeof decode>;
  },
) {
  const { photos, mode } = p;
  const contract = mode === "contract",
    cards = mode === "letter" || mode === "test" || mode === "guide" || mode === "campaign";
  const [title, setTitle] = useState(p.title),
    [state, setState] = useState(p.initial.length ? "변경 없음" : "새 문서");
  const [gate, setGate] = useState(p.gate ?? null),
    [status, setStatus] = useState(p.status ?? "draft");
  const [reading, setReading] = useState<Block[] | null>(
    p.initialPreview ? p.initial : null,
  );
  const [menu, setMenu] = useState<Menu | null>(null),
    [photo, setPhoto] = useState<string | null>(null),
    [pdf, setPdf] = useState(false);
  const [count, setCount] = useState(0),
    [dirty, setDirty] = useState(false),
    [busy, setBusy] = useState(false);
  const [choices, setChoices] = useState<string[]>([]);
  const [labels, setLabels] = useState<string[]>([]);
  const [published, setPublished] = useState(p.status === "published");
  const exitAt = useRef<number | null>(null);
  const titleField = useRef<HTMLInputElement>(null),
    input = useRef<HTMLInputElement>(null);
  const composing = useRef(false),
    deferred = useRef(false),
    unformatted = useRef(false);
  const handler = useRef<(auto?: boolean) => void>(() => {}),
    latest = useRef(p);
  useEffect(() => {
    latest.current = p;
  });
  const [queue] = useState(() => new SaveQueue());
  useEffect(
    () =>
      queue.subscribe((message, error) => {
        if (photos.signal.aborted) return;
        setState(message);
        setDirty(queue.dirty);
        setBusy(queue.running);
        latest.current.onDirty?.(queue.dirty);
        latest.current.onBusy?.(queue.running);
        if (message === "저장 실패") warn(problem(error));
        if (message === "저장됨") {
          toast("저장했습니다.");
          latest.current.onSaved?.();
          if (exitAt.current === queue.persisted) latest.current.onExit?.();
        }
        if (!queue.running) exitAt.current = null;
      }),
    [photos, queue],
  );
  useEffect(() => {
    if (p.imported && !queue.dirty) queue.change();
  }, [p.imported, queue]);
  const editor: import("@tiptap/react").Editor | null = useEditor({
    immediatelyRender: false,
    shouldRerenderOnTransaction: false,
    extensions: p.list,
    content: p.data.doc,
    onUpdate: ({ transaction }) => {
      if (!transaction.getMeta("ttService")) queue.change();
    },
    editorProps: {
      attributes: {
        "aria-label": "문서 본문",
        role: "textbox",
        "aria-multiline": "true",
        "aria-describedby": "tt-keys",
        class: "tt-prose document-content",
      },
      scrollMargin: { top: 125, bottom: 50, left: 8, right: 8 },
      handleKeyDown(view, event) {
        if (event.isComposing || view.composing || event.keyCode === 229)
          return false;
        if (event.key.toLowerCase() === "v")
          unformatted.current = event.shiftKey;
        if (
          (event.ctrlKey || event.metaKey) &&
          event.key.toLowerCase() === "k"
        ) {
          event.preventDefault();
          setMenu("link");
          return true;
        }
        return false;
      },
      handleClickOn(view, _pos, node, pos, event, direct) {
        if (view.composing) return false;
        if (
          direct &&
          ["buttonLink", "image", "linkPreview"].includes(node.type.name)
        ) {
          view.dispatch(
            view.state.tr.setSelection(
              NodeSelection.create(view.state.doc, pos),
            ),
          );
          view.focus();
          if (node.type.name === "buttonLink") setMenu("buttonLink");
          return true;
        }
        if ((event.target as Element).closest("a")) {
          event.preventDefault();
          editor?.chain().setTextSelection(_pos).extendMarkRange("link").run();
          setMenu("link");
          return true;
        }
        return false;
      },
      handlePaste(view, event) {
        const plain = unformatted.current;
        unformatted.current = false;
        if (!editor || !event.clipboardData || view.composing) return false;
        event.preventDefault();
        try {
          paste(editor, event.clipboardData, photos, warn, cards, plain);
        } catch {
          warn("붙여넣기에 실패했습니다. 서식 없이 다시 시도해 주세요.");
        }
        return true;
      },
      handleDrop(view, event, _slice, moved) {
        if (
          !editor ||
          moved ||
          !event.dataTransfer ||
          (!event.dataTransfer.files.length &&
            !event.dataTransfer.getData("text/html"))
        )
          return false;
        event.preventDefault();
        const pos = view.posAtCoords({
          left: event.clientX,
          top: event.clientY,
        })?.pos;
        return paste(
          editor,
          event.dataTransfer,
          photos,
          warn,
          cards,
          false,
          pos,
        );
      },
    },
  });
  useEffect(() => {
    if (!editor) return;
    let timer: ReturnType<typeof setTimeout>;
    function measure() {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (!editor || editor.isDestroyed) return;
        const doc = editor.state.doc;
        let length = doc.textContent.length;
        doc.descendants((n) => {
          if (n.type.name === "buttonLink") length += n.attrs.label.length;
        });
        setCount(length);
        if (mode === "admin") {
          const ids: string[] = [];
          const excerpts: string[] = [];
          doc.forEach((n) => {
            ids.push(n.attrs.blockId);
            excerpts.push(
              (
                n.textContent.trim() ||
                n.attrs.label ||
                n.attrs.title ||
                n.attrs.alt ||
                (
                  {
                    image: "사진",
                    horizontalRule: "구분선",
                    table: "표",
                  } as Record<string, string>
                )[n.type.name] ||
                "빈 문단"
              ).slice(0, 32),
            );
          });
          setChoices(ids);
          setLabels(excerpts);
        }
      }, 180);
    }
    measure();
    editor.on("update", measure);
    if (cards)
      editor.state.doc.forEach((n) => {
        if (n.type.name === "linkPreview")
          refreshCard(editor, n.attrs.blockId, n.attrs.url, photos, false);
      });
    return () => {
      clearTimeout(timer);
      editor.off("update", measure);
    };
  }, [editor, mode, photos, cards]);
  useEffect(() => {
    function unload(ev: BeforeUnloadEvent) {
      if (queue.dirty || queue.running) {
        ev.preventDefault();
        ev.returnValue = true;
      }
    }
    function key(ev: KeyboardEvent) {
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "s") {
        ev.preventDefault();
        if (!document.querySelector(".tt-modal[open]")) handler.current();
      }
    }
    function navigate(ev: MouseEvent) {
      if (!queue.dirty && !queue.running) return;
      if (
        ev.button ||
        ev.ctrlKey ||
        ev.metaKey ||
        ev.shiftKey ||
        ev.altKey ||
        ev.defaultPrevented
      )
        return;
      const link = ev.target instanceof Element ? ev.target.closest("a") : null;
      if (
        !link ||
        link.target ||
        link.hasAttribute("download") ||
        link.origin !== location.origin ||
        link.closest(".tt-prose") ||
        (link.pathname === location.pathname && link.search === location.search)
      )
        return;
      if (
        queue.running ||
        !window.confirm("저장하지 않은 변경 내용을 버리고 이동할까요?")
      ) {
        ev.preventDefault();
        ev.stopPropagation();
        if (queue.running) toast("저장 중입니다.", { tone: "info" });
      }
    }
    document.addEventListener("click", navigate, true);
    window.addEventListener("beforeunload", unload);
    window.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("click", navigate, true);
      window.removeEventListener("beforeunload", unload);
      window.removeEventListener("keydown", key);
    };
  }, [queue]);
  function save(auto = false) {
    if (!editor || photos.signal.aborted) return;
    if (composing.current || editor.view.composing) {
      deferred.current = true;
      return;
    }
    if (!contract && !title.trim()) {
      warn("제목을 입력해 주세요.");
      if (reading) setReading(null);
      requestAnimationFrame(() => titleField.current?.focus());
      return;
    }
    if (
      !queue.dirty &&
      !p.allowClean &&
      !queue.running &&
      (p.initial.length || queue.persisted)
    )
      return;
    const doc = editor.state.doc;
    let meaningful = !!doc.textContent.trim();
    doc.descendants((n) => {
      if (
        [
          "image",
          "buttonLink",
          "linkPreview",
          "horizontalRule",
          "table",
        ].includes(n.type.name)
      )
        meaningful = true;
    });
    if (
      !meaningful &&
      !p.initial.some(
        (b) =>
          b.type === "image" ||
          (b.type === "rich_text" && b.content.type === "image"),
      )
    ) {
      warn("본문을 입력해 주세요.");
      editor.commands.focus();
      return;
    }
    let boundary = gate;
    if (boundary) {
      const ids: Block[] = [];
      doc.forEach((n) => {
        ids.push({ type: "paragraph", id: n.attrs.blockId, content: "" });
      });
      if (!gateValid(ids, boundary)) {
        if (
          auto ||
          !confirm(
            mode === "external"
              ? "기존 문서의 공개 범위 기준이 사라졌습니다. 제한을 해제하고 비공개 초안으로 저장할까요?"
              : "기준 블록이 삭제되었거나 마지막으로 이동했습니다. 리드게이트를 해제하고 저장할까요?",
          )
        )
          return;
        boundary = null;
        setGate(null);
        queue.change();
      }
    }
    const snapshot = doc.toJSON();
    const pending = Array.from(photos.cards);
    queue.request(async () => {
      setState("사진·카드 준비 중");
      await Promise.all(pending);
      photos.signal.throwIfAborted();
      if (pending.length)
        snapshot.content = snapshot.content.map((node: JSONContent) => {
          if (node.type !== "linkPreview") return node;
          let result = node;
          editor.state.doc.forEach((n) => {
            if (
              n.attrs.blockId === node.attrs?.blockId &&
              (n.type.name === "linkPreview" ||
                (n.type.name === "paragraph" &&
                  n.textContent === node.attrs?.url))
            )
              result = n.toJSON();
          });
          return result;
        });
      const final = await photos.resolve(snapshot, p.upload);
      photos.signal.throwIfAborted();
      const content = encode(
        editor.schema.nodeFromJSON(final),
        p.data.originals,
      );
      setState("저장 중");
      await p.write(
        {
          title: title.trim(),
          content,
          auto,
          status,
          leadGateAfterBlockId: boundary,
        },
        photos.signal,
      );
      if (mode === "admin" && !photos.signal.aborted)
        setPublished(status === "published");
    });
  }
  function canExit() {
    if (queue.running) {
      toast("저장 중입니다.", { tone: "info" });
      return false;
    }
    return !queue.dirty || confirm("저장하지 않은 변경 내용을 버릴까요?");
  }
  function preview() {
    if (!editor || editor.view.composing) return;
    if (reading) {
      setReading(null);
      requestAnimationFrame(() => editor.commands.focus());
      return;
    }
    try {
      setReading(
        encode(
          editor.schema.nodeFromJSON(photos.substitute(editor.getJSON())),
          p.data.originals,
          true,
        ),
      );
    } catch (e) {
      warn(problem(e));
    }
  }
  function append(nodes: JSONContent[]) {
    if (!editor) return;
    if (editor.state.doc.childCount + nodes.length > 500) {
      warn("최대 500개까지 가능합니다. PDF를 나누어 주세요.");
      return;
    }
    editor
      .chain()
      .focus()
      .insertContentAt(editor.state.doc.content.size, nodes)
      .run();
    setPdf(false);
  }
  useImperativeHandle(p.controls, () => ({
    save,
    canExit,
    preview,
    append,
    changed: () => queue.change(),
  }));
  useEffect(() => {
    handler.current = save;
  });
  useEffect(() => {
    if (contract && p.autoSaveMs) {
      const timer = setInterval(() => {
        if (queue.dirty && !queue.running) handler.current(true);
      }, p.autoSaveMs);
      return () => clearInterval(timer);
    }
  }, [contract, p.autoSaveMs, queue]);
  if (!editor) return null;
  function choose(fileList: FileList | null, replace = false) {
    if (!fileList || !editor) return;
    const nodes: JSONContent[] = [];
    for (const file of Array.from(fileList)) {
      try {
        nodes.push({
          type: "image",
          attrs: { src: photos.stage(file), alt: file.name },
        });
      } catch (e) {
        warn(problem(e));
      }
    }
    if (replace && nodes.length)
      editor
        .chain()
        .focus()
        .updateAttributes("image", { src: nodes[0].attrs!.src })
        .run();
    else if (nodes.length) editor.chain().focus().insertContent(nodes).run();
  }
  return (
    <section
      className={"tt-shell" + (contract ? " tt-contract" : "")}
      onCompositionStart={() => {
        composing.current = true;
      }}
      onCompositionEnd={() => {
        composing.current = false;
        setTimeout(() => {
          if (deferred.current) {
            deferred.current = false;
            handler.current();
          }
        }, 30);
      }}
      onKeyDown={(ev) => {
        if (
          ev.key === "Escape" &&
          !menu &&
          !photo &&
          !pdf &&
          !ev.nativeEvent.isComposing
        ) {
          if (contract) {
            ev.preventDefault();
            ev.stopPropagation();
            if (
              !queue.running &&
              window.confirm("저장한 뒤 템플릿 편집을 종료할까요?")
            ) {
              exitAt.current = queue.revision;
              save();
              if (!queue.running) exitAt.current = null;
            }
          } else if (reading) preview();
          else if (p.onExit && canExit()) p.onExit();
        }
      }}
    >
      <header>
        <strong>{p.caption}</strong>
        <span role="status" aria-live="polite">
          {state}
        </span>
        <div className="tt-flush" />
        {p.actions?.(canExit)}
        <button onClick={preview}>
          {reading ? <Pencil /> : <Eye />}
          {reading ? "편집" : "미리보기"}
        </button>
        {!contract && (
          <button
            className="tt-primary"
            disabled={
              (!dirty &&
                !p.allowClean &&
                (!!p.initial.length || state === "저장됨") &&
                !busy) ||
              !!photo ||
              !!menu
            }
            onMouseDown={(ev) => ev.preventDefault()}
            onClick={() => save()}
          >
            <Disk />
            저장
          </button>
        )}
      </header>
      {mode === "test" && (
        <p className="tt-help">
          이 브라우저에 테스트 문서 한 개만 저장합니다. 새 문서나 예시를
          저장하면 이전 문서를 덮어씁니다.
        </p>
      )}
      {mode === "campaign" && (
        <p className="tt-help">
          캠페인의 다른 변경 사항도 초안에 함께 저장됩니다. 고객 화면에는 게시
          후 반영됩니다.
        </p>
      )}
      {mode === "admin" && (
        <div className="tt-config">
          <span>공개 상태</span>
          <select
            aria-label="공개 상태"
            value={status}
            onChange={(ev) => {
              setStatus(ev.target.value as Save["status"]);
              queue.change();
            }}
          >
            <option value="draft">비공개</option>
            <option value="published">공개</option>
          </select>
          <span>리드게이트</span>
          <select
            className="min-w-0 max-w-full"
            aria-label="리드게이트 위치"
            disabled={choices.length < 2 && !gate}
            value={gate || ""}
            onChange={(ev) => {
              setGate(ev.target.value || null);
              queue.change();
            }}
          >
            <option value="">사용 안 함</option>
            {choices.slice(0, -1).map((id, i) => (
              <option key={id} value={id}>
                {i + 1}번째 블록 뒤 · {labels[i]}
              </option>
            ))}
            {gate && !choices.slice(0, -1).includes(gate) && (
              <option value={gate}>제한 해제 예정</option>
            )}
          </select>
          {published && p.publicPath && (
            <a
              className="ml-auto text-primary underline"
              href={p.publicPath}
              target="_blank"
              rel="noopener noreferrer"
            >
              공개 페이지
            </a>
          )}
        </div>
      )}
      <div className="tt-scroll" hidden={!!reading}>
        <Toolbar
          editor={editor}
          menu={setMenu}
          image={() => input.current?.click()}
          photo={
            cards
              ? () => setPhoto(editor.getAttributes("image").src)
              : undefined
          }
          pdf={p.pdf ? () => setPdf(true) : undefined}
        />
        <input
          ref={input}
          hidden
          type="file"
          multiple
          accept="image/png,image/jpeg,image/webp"
          onChange={(ev) => {
            choose(ev.target.files);
            ev.target.value = "";
          }}
        />
        <input
          hidden
          type="file"
          className="tt-replace"
          accept="image/png,image/jpeg,image/webp"
          onChange={(ev) => {
            choose(ev.target.files, true);
            ev.target.value = "";
          }}
        />
        <div className="tt-paper">
          {!contract && (
            <input
              ref={titleField}
              className="document-title"
              aria-label="문서 제목"
              placeholder="제목을 입력하세요"
              value={p.displayTitle || title}
              readOnly={p.fixedTitle}
              maxLength={200}
              onChange={(ev) => {
                setTitle(ev.target.value);
                queue.change();
              }}
            />
          )}
          <EditorContent editor={editor} />
        </div>
      </div>
      {reading && (
        <div className="tt-scroll">
          <article className="tt-paper">
            {!contract && (
              <h2 className="document-title">{p.displayTitle || title}</h2>
            )}
            {p.preview(reading)}
          </article>
        </div>
      )}
      <footer>
        <span id="tt-keys">
          Tab 들여쓰기 · Shift+Tab 도구 모음 · Ctrl/⌘+S 저장
        </span>
        <span>{count.toLocaleString("ko-KR")}자</span>
      </footer>
      {menu && (
        <LinkDialog editor={editor} kind={menu} close={() => setMenu(null)} />
      )}
      {photo && (
        <Photo
          src={photo}
          guideId={mode === "guide" ? p.guideId : undefined}
          photos={photos}
          close={() => {
            setPhoto(null);
            editor.commands.focus();
          }}
          apply={(src) => {
            if (editor.getAttributes("image").src === photo)
              editor.commands.updateAttributes("image", { src });
          }}
        />
      )}
      {pdf && p.pdf && (
        <Pdf {...p.pdf} append={append} close={() => setPdf(false)} />
      )}
    </section>
  );
}
