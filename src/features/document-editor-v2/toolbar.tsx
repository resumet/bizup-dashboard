import { useEditorState, type Editor } from "@tiptap/react";
import { NodeSelection } from "@tiptap/pm/state";
import { closeHistory } from "@tiptap/pm/history";
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Highlighter,
  Link2,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  List,
  ListOrdered,
  ListChecks,
  Quote,
  Lightbulb,
  Table2,
  ImagePlus,
  Megaphone,
  Undo2,
  Redo2,
  Minus,
  CodeXml,
  SquareCode,
  Rows3,
  Columns3,
  BetweenHorizontalEnd,
  BetweenVerticalEnd,
  TableRowsSplit,
  Trash2,
  FileText,
  X,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { address, heights, icons, sizes } from "./codec";

export type Menu = "link" | "buttonLink";
function formatting(e: Editor) {
  const {
    doc,
    selection: { from, to, empty },
  } = e.state;
  const fields = ["fontSize", "lineHeight"];
  const values: Record<string, Set<string>> = {
    fontSize: new Set(),
    lineHeight: new Set(),
    paragraph: new Set(),
  };
  const marks = [
    "bold",
    "italic",
    "underline",
    "strike",
    "highlight",
    "link",
    "code",
  ];
  const tally: Record<string, number> = {};
  let total = 0;
  doc.nodesBetween(from, to, (n) => {
    if (n.isTextblock)
      values.paragraph.add(
        n.type.name === "heading" ? String(n.attrs.level) : "0",
      );
    if (!n.isText || empty) return;
    total++;
    const a = n.marks.find((m) => m.type.name === "textStyle")?.attrs;
    for (const key of fields) values[key].add(a?.[key] || "");
    n.marks.forEach((m) => {
      tally[m.type.name] = (tally[m.type.name] ?? 0) + 1;
    });
  });
  const get = (key: string) =>
    values[key].size > 1
      ? "혼합"
      : (Array.from(values[key])[0] ?? e.getAttributes("textStyle")[key] ?? "");
  return {
    font: get("fontSize"),
    line: get("lineHeight"),
    block: get("paragraph") || "0",
    mixed: marks.filter((m) => !!tally[m] && tally[m] < total),
    active: [
      ...marks,
      "bulletList",
      "orderedList",
      "taskList",
      "blockquote",
      "callout",
      "codeBlock",
      "table",
      "image",
      "buttonLink",
    ].filter((m) => e.isActive(m)),
    align:
      e.getAttributes("paragraph").textAlign ||
      e.getAttributes("heading").textAlign ||
      "left",
    icon: e.getAttributes("callout").icon,
    undo: e.can().undo(),
    redo: e.can().redo(),
  };
}
type Props = {
  editor: Editor;
  menu: (s: Menu) => void;
  image: () => void;
  photo?: () => void;
  pdf?: () => void;
};
export function Toolbar({ editor: e, menu, image, photo, pdf }: Props) {
  const s = useEditorState({
    editor: e,
    selector: ({ editor }) => formatting(editor),
  });
  const is = (key: string) => s.active.includes(key);
  function button(
    name: string,
    Icon: LucideIcon,
    run: () => unknown,
    active?: string | boolean,
    disabled = false,
  ) {
    const mixed = typeof active === "string" && s.mixed.includes(active);
    return (
      <button
        key={name}
        type="button"
        title={name + (mixed ? " · 혼합" : "")}
        aria-label={name}
        aria-pressed={
          mixed ? "mixed" : typeof active === "string" ? is(active) : active
        }
        disabled={disabled}
        onMouseDown={(ev) => ev.preventDefault()}
        onClick={() => {
          if (e.view.composing) return;
          // Adjacent structural edits, such as inserting a table and then a row,
          // should remain separate undo steps even on rapid clicks.
          e.view.dispatch(closeHistory(e.state.tr));
          run();
        }}
      >
        <Icon size={17} />
      </button>
    );
  }
  function select(
    label: string,
    current: string,
    choices: string[][],
    apply: (v: string) => void,
  ) {
    return (
      <select
        aria-label={label}
        title={label}
        value={current}
        onChange={(ev) => {
          if (e.view.composing) return;
          e.view.dispatch(closeHistory(e.state.tr));
          apply(ev.target.value);
        }}
      >
        {current === "혼합" && <option disabled>혼합</option>}
        {current &&
          current !== "혼합" &&
          !choices.some(([value]) => current === value) && (
            <option disabled value={current}>
              {current}
            </option>
          )}
        {choices.map(([id, name]) => (
          <option value={id} key={id}>
            {name}
          </option>
        ))}
      </select>
    );
  }
  const cmd = () => e.chain().focus();
  const table = !is("table");
  const letter = e.extensionManager.extensions.some(x=>x.name==="letterColors");
  return (
    <div className="tt-tool">
      <div role="group" aria-label="문단 및 글자 서식">
        {select(
          "문단",
          s.block,
          [
            ["0", "본문"],
            ["1", "큰 제목 H1"],
            ["2", "작은 제목 H2"],
            ["3", "소제목 H3"],
          ],
          (v) =>
            v === "0"
              ? cmd().setParagraph().run()
              : cmd()
                  .setHeading({ level: Number(v) as 1 | 2 | 3 })
                  .run(),
        )}
        {select(
          "글자 크기",
          s.font,
          [["", "기본 크기"], ...sizes.map((v) => [v, v])],
          (v) => (v ? cmd().setFontSize(v).run() : cmd().unsetFontSize().run()),
        )}
        {select(
          "행간",
          s.line,
          [
            ["", "기본 행간"],
            ...heights.map((v) => [v, "행간 " + (v === "2" ? "2.0" : v)]),
          ],
          (v) =>
            v ? cmd().setLineHeight(v).run() : cmd().unsetLineHeight().run(),
        )}
        <i />
        {button("굵게", Bold, () => cmd().toggleBold().run(), "bold")}
        {button("기울임", Italic, () => cmd().toggleItalic().run(), "italic")}
        {button(
          "밑줄",
          Underline,
          () => cmd().toggleUnderline().run(),
          "underline",
        )}
        {button(
          "취소선",
          Strikethrough,
          () => cmd().toggleStrike().run(),
          "strike",
        )}
        {button(
          "형광펜",
          Highlighter,
          () => cmd().toggleHighlight().run(),
          "highlight",
        )}
        {button("링크", Link2, () => menu("link"), "link")}
        <i />
        {button("인라인 코드", CodeXml, () => cmd().toggleCode().run(), "code")}
        {button(
          "코드 블록",
          SquareCode,
          () => cmd().toggleCodeBlock().run(),
          "codeBlock",
        )}
        {button("구분선", Minus, () => cmd().setHorizontalRule().run())}
        <i />
        {button(
          "실행 취소",
          Undo2,
          () => cmd().undo().run(),
          undefined,
          !s.undo,
        )}
        {button(
          "다시 실행",
          Redo2,
          () => cmd().redo().run(),
          undefined,
          !s.redo,
        )}
      </div>
      <div role="group" aria-label="배치 및 삽입">
        {button(
          "왼쪽 정렬",
          AlignLeft,
          () => cmd().setTextAlign("left").run(),
          s.align === "left",
        )}
        {button(
          "가운데 정렬",
          AlignCenter,
          () => cmd().setTextAlign("center").run(),
          s.align === "center",
        )}
        {button(
          "오른쪽 정렬",
          AlignRight,
          () => cmd().setTextAlign("right").run(),
          s.align === "right",
        )}
        {button(
          "양쪽 정렬",
          AlignJustify,
          () => cmd().setTextAlign("justify").run(),
          s.align === "justify",
        )}
        <i />
        {button(
          "글머리 목록",
          List,
          () => cmd().toggleBulletList().run(),
          "bulletList",
        )}
        {button(
          "번호 목록",
          ListOrdered,
          () => cmd().toggleOrderedList().run(),
          "orderedList",
        )}
        {button(
          "체크 항목",
          ListChecks,
          () =>
            e.isActive("taskItem")
              ? cmd().splitListItem("taskItem").run()
              : cmd().toggleTaskList().run(),
          "taskList",
        )}
        {button(
          "인용",
          Quote,
          () => cmd().toggleBlockquote().run(),
          "blockquote",
        )}
        {button(
          "콜아웃",
          Lightbulb,
          () => cmd().toggleWrap("callout").run(),
          "callout",
        )}
        {is("callout") &&
          select(
            "콜아웃 아이콘",
            s.icon,
            Array.from(new Set([s.icon, ...icons])).map((v) => [v, v]),
            (icon) => cmd().updateAttributes("callout", { icon }).run(),
          )}
        <i />
        {button(
          "표 삽입",
          Table2,
          () =>
            cmd().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
          false,
          !table,
        )}
        {letter && <>
          <button type="button" disabled={!table} onClick={()=>cmd().insertContent({
            type:"table",content:Array.from({length:5},(_,r)=>({type:"tableRow",content:["배운 것","실제로 실행한 것","달라진 결과"].map((title,c)=>({
              type:r?"tableCell":"tableHeader",
              attrs:{fill:r?(c===2?"#f3f5ff":"#ffffff"):"#1d2455",ink:r?"#142238":c===2?"#d6f25b":"#ffffff"},
              content:[{type:"paragraph",content:[{type:"text",text:r?["주제","실행 내용","결과"][c]:title,marks:c!==1||!r?[{type:"bold"}]:[]}]}],
            }))})),
          }).run()}>성과표</button>
          {!table && <>
            <label>셀 배경<input type="color" aria-label="셀 배경색" defaultValue="#f3f5ff" onChange={ev=>cmd().setCellAttribute("fill",ev.target.value).run()}/></label>
            <label>셀 글자<input type="color" aria-label="셀 글자색" defaultValue="#142238" onChange={ev=>cmd().setCellAttribute("ink",ev.target.value).run()}/></label>
            <button type="button" onClick={()=>cmd().setCellAttribute("fill",null).setCellAttribute("ink",null).run()}>색 초기화</button>
          </>}
        </>}
        {button(
          "아래 행 추가",
          BetweenHorizontalEnd,
          () => cmd().addRowAfter().run(),
          undefined,
          table,
        )}
        {button(
          "오른쪽 열 추가",
          BetweenVerticalEnd,
          () => cmd().addColumnAfter().run(),
          undefined,
          table,
        )}
        {button(
          "헤더 전환",
          TableRowsSplit,
          () => cmd().toggleHeaderRow().run(),
          undefined,
          table,
        )}
        {button(
          "행 삭제",
          Rows3,
          () => cmd().deleteRow().run(),
          undefined,
          table,
        )}
        {button(
          "열 삭제",
          Columns3,
          () => cmd().deleteColumn().run(),
          undefined,
          table,
        )}
        {button(
          "표 삭제",
          Trash2,
          () => cmd().deleteTable().run(),
          undefined,
          table,
        )}
        <i />
        {button("사진 추가", ImagePlus, image)}
        {button("버튼 링크", Megaphone, () => menu("buttonLink"), "buttonLink")}
        {pdf && button("PDF 가져오기", FileText, pdf)}
        {is("image") && photo && (
          <button type="button" onClick={photo}>
            사진 편집
          </button>
        )}
        {(is("image") || is("buttonLink")) &&
          button("선택 삭제", X, () => cmd().deleteSelection().run())}
      </div>
    </div>
  );
}

export function LinkDialog({
  editor: e,
  kind,
  close,
}: {
  editor: Editor;
  kind: Menu;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cta = kind === "buttonLink";
  const colors=cta && e.extensionManager.extensions.some(x=>x.name==="letterColors");
  const [buttonColor,setButtonColor]=useState(e.getAttributes(kind).buttonColor || "#d6f25b");
  const editing =
    cta && e.state.selection instanceof NodeSelection && e.isActive(kind);
  const [label, setLabel] = useState(
    editing ? e.getAttributes(kind).label : "자세히 보기",
  );
  const [url, setUrl] = useState(
    e.getAttributes(kind)[cta ? "url" : "href"] || "",
  );
  const [error, setError] = useState("");
  useEffect(() => {
    const d = dialog.current!;
    d.showModal();
    return () => d.close();
  }, []);
  function done() {
    close();
    e.commands.focus();
  }
  return (
    <dialog
      className="tt-modal"
      aria-label={cta ? "버튼 링크" : "링크"}
      ref={dialog}
      onCancel={done}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const href = address(url);
          if (!href || !label.trim())
            return setError("문구와 올바른 웹 주소를 입력해 주세요.");
          const attrs = { label: label.trim(), url: href, ...(colors?{buttonColor}:{}) };
          if (cta) {
            if (editing) e.commands.updateAttributes(kind, attrs);
            else e.commands.insertContent({ type: kind, attrs });
          } else {
            const chain = e.chain();
            if (e.state.selection.empty) chain.extendMarkRange("link");
            chain.setLink({ href }).run();
          }
          done();
        }}
      >
        {colors && <label>버튼 배경색<input type="color" value={buttonColor} onChange={ev=>setButtonColor(ev.target.value)}/></label>}
        <h2>{cta ? "버튼 링크" : "링크"}</h2>
        {cta && (
          <label>
            버튼 문구
            <input
              value={label}
              onChange={(ev) => setLabel(ev.target.value)}
              maxLength={200}
            />
          </label>
        )}
        <label>
          웹 주소
          <input
            value={url}
            onChange={(ev) => setUrl(ev.target.value)}
            placeholder="https://"
            maxLength={2048}
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <footer>
          {!cta && e.isActive(kind) && (
            <button
              type="button"
              onClick={() => {
                e.chain().extendMarkRange("link").unsetLink().run();
                done();
              }}
            >
              링크 해제
            </button>
          )}
          <button type="button" onClick={done}>
            취소
          </button>
          <button className="tt-primary">적용</button>
        </footer>
      </form>
    </dialog>
  );
}
