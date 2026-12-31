import {colorHex,contrast} from "@/lib/email-nurturing/letter-colors";
import { Extension, Node } from "@tiptap/core";
import { closeHistory } from "@tiptap/pm/history";
import { Plugin, NodeSelection, TextSelection } from "@tiptap/pm/state";
import StarterKit from "@tiptap/starter-kit";
import { TextStyle, FontSize, LineHeight } from "@tiptap/extension-text-style";
import Highlight from "@tiptap/extension-highlight";
import TextAlign from "@tiptap/extension-text-align";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import { TableKit } from "@tiptap/extension-table";
import Image from "@tiptap/extension-image";
import Placeholder from "@tiptap/extension-placeholder";
import { web, uuid } from "./codec";
import type { Photos } from "./media";

const Callout = Node.create({
  name: "callout",
  group: "block",
  content: "block+",
  defining: true,
  addAttributes() {
    return {
      icon: {
        default: "💡",
        parseHTML: (e) => e.getAttribute("data-icon") || "💡",
      },
    };
  },
  parseHTML() {
    return [{ tag: "aside" }];
  },
  renderHTML({ node }) {
    return ["aside", { "data-icon": node.attrs.icon }, 0];
  },
});
function actionNode(card: boolean, letter = false) {
  return Node.create({
    name: card ? "linkPreview" : "buttonLink",
    group: "block",
    atom: true,
    draggable: true,
    addAttributes() {
      const fields = card
        ? ["url", "title", "description", "imageUrl"]
        : letter ? ["url","label","buttonColor"] : ["url", "label"];
      return Object.fromEntries(
        fields.map((field) => [
          field,
          {
            default: field === "imageUrl" ? null : "",
            parseHTML: (el: HTMLElement) =>
              el.getAttribute("data-" + field.toLowerCase()),
          },
        ]),
      );
    },
    parseHTML() {
      return [
        {
          tag: "div[data-kind=" + this.name + "]",
          getAttrs: (e) => (web(e.getAttribute("data-url")) ? {} : false),
        },
      ];
    },
    renderHTML({ node }) {
      const a = node.attrs;
      const data = Object.fromEntries(
        Object.keys(a)
          .filter((k) => a[k] != null)
          .map((k) => ["data-" + k.toLowerCase(), a[k]]),
      );
      return card
        ? [
            "div",
            { "data-kind": this.name, ...data },
            ["strong", a.title || a.url],
            ["p", a.description || ""],
            ["small", a.url],
          ]
        : ["div", { "data-kind": this.name, ...data }, ["span", colorHex(a.buttonColor) ? {style:"background-color:"+a.buttonColor+";color:"+contrast(a.buttonColor)} : {}, a.label]];
    },
    renderText({ node }) {
      return node.attrs.label || node.attrs.url;
    },
  });
}
const Blocks = Extension.create({
  name: "documentRules",
  priority: 1100,
  addGlobalAttributes() {
    const fields = [
      "sourcePage",
      "sourceJobId",
      "sourceConfidence",
      "sourceBbox",
      "extractionMethod",
      "userEdited",
      "blockId",
    ];
    return [
      {
        types: [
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
        ],
        attributes: Object.fromEntries(
          fields.map((key) => [
            key,
            {
              default: null,
              rendered: false,
              keepOnSplit: false,
              parseHTML: () => null,
            },
          ]),
        ),
      },
    ];
  },
  addProseMirrorPlugins() {
    return [
      new Plugin({
        appendTransaction(transactions, old, state) {
          if (!transactions.some((t) => t.docChanged)) return;
          const ids = new Set<string>(),
            tr = state.tr;
          state.doc.forEach((node, pos) => {
            let id = node.attrs.blockId;
            if (!uuid.test(id) || ids.has(id)) id = crypto.randomUUID();
            ids.add(id);
            const edited =
              node.attrs.sourceJobId &&
              !node.attrs.userEdited &&
              pos < old.doc.content.size &&
              old.doc.nodeAt(pos)?.attrs.blockId === id &&
              !old.doc.nodeAt(pos)?.eq(node);
            if (id !== node.attrs.blockId || edited)
              tr.setNodeMarkup(pos, undefined, {
                ...node.attrs,
                blockId: id,
                ...(edited ? { userEdited: true } : {}),
              });
          });
          return tr.docChanged ? tr : undefined;
        },
      }),
    ];
  },
  addKeyboardShortcuts() {
    const editor = this.editor;
    return {
      "Alt-Tab": () => false,
      Tab: () => {
        if (editor.view.composing) return false;
        const { selection: s, tr, doc } = editor.state;
        if (s.empty) {
          editor.view.dispatch(
            closeHistory(tr).insertText("   ").scrollIntoView(),
          );
          editor.view.dispatch(closeHistory(editor.state.tr));
          return true;
        }
        const starts: number[] = [];
        doc.nodesBetween(s.from, s.to, (n, p) => {
          if (n.isTextblock) {
            starts.push(p + 1);
            return false;
          }
        });
        if (!starts.length) return false;
        for (const p of starts.reverse()) tr.insertText("   ", p);
        editor.view.dispatch(closeHistory(tr).scrollIntoView());
        editor.view.dispatch(closeHistory(editor.state.tr));
        return true;
      },
      "Shift-Tab": () => {
        if (editor.view.composing) return false;
        editor.view.dom
          .closest(".tt-shell")
          ?.querySelector<HTMLElement>(".tt-tool select")
          ?.focus();
        return true;
      },
      Enter: () => {
        if (editor.view.composing) return false;
        const { selection: s, tr, schema } = editor.state;
        if (!(s instanceof NodeSelection) || !s.node.isAtom) return false;
        tr.insert(s.to, schema.nodes.paragraph.create());
        editor.view.dispatch(
          tr
            .setSelection(TextSelection.create(tr.doc, s.to + 1))
            .scrollIntoView(),
        );
        return true;
      },
    };
  },
});
export function extensions(photos?: Photos, letter=false) {
  const Picture = Image.extend({
    addNodeView() {
      return ({ node, editor, getPos }) => {
        const dom = document.createElement("figure"),
          img = document.createElement("img"),
          actions = document.createElement("div");
        dom.contentEditable = "false";
        dom.append(img, actions);
        img.alt = node.attrs.alt || "";
        img.title = node.attrs.title || "";
        if (node.attrs.width) img.width = Number(node.attrs.width);
        const key = node.attrs.src;
        function render() {
          const a = photos?.assets.get(key);
          const src = a ? a.preview : key;
          if (src && img.getAttribute("src") !== src) img.src = src;
          actions.replaceChildren();
          if (a?.error || !src) {
            actions.textContent = a?.error || "사진 처리 중…";
            if (a?.error)
              for (const label of ["재시도", "교체", "삭제"]) {
                const button = document.createElement("button");
                button.type = "button";
                button.textContent = label;
                button.onclick = (event) => {
                  event.stopPropagation();
                  const p = getPos();
                  if (p == null) return;
                  editor.commands.setNodeSelection(p);
                  if (label === "재시도") {
                    photos?.retry(key);
                    return;
                  }
                  if (label === "삭제") editor.commands.deleteSelection();
                  else
                    dom
                      .closest(".tt-shell")
                      ?.querySelector<HTMLInputElement>(".tt-replace")
                      ?.click();
                };
                actions.append(button);
              }
          }
        }
        photos?.listeners.add(render);
        render();
        return {
          dom,
          stopEvent: (event) => event.target instanceof HTMLButtonElement,
          ignoreMutation: () => true,
          destroy: () => {
            photos?.listeners.delete(render);
          },
        };
      };
    },
  });
  return [
    Blocks,
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      trailingNode: false,
      link: {
        openOnClick: false,
        defaultProtocol: "https",
        autolink: true,
        isAllowedUri: (value) =>
          web(value) ||
          (!String(value).includes(":") && web("https://" + value)),
      },
    }),
    Placeholder.configure({
      placeholder: "내용을 입력하거나 사진과 표를 붙여넣으세요.",
      showOnlyCurrent: true,
    }),
    TextStyle,
    FontSize,
    LineHeight,
    Highlight,
    TextAlign.configure({ types: ["paragraph", "heading"] }),
    TaskList,
    TaskItem.configure({ nested: true }),
    TableKit.configure({
      table: { resizable: true, allowTableNodeSelection: true },
    }),
    Picture,
    Callout,
    ...(letter ? [Extension.create({
      name:"letterColors",
      addGlobalAttributes(){
        return [{types:["tableHeader","tableCell"],attributes:Object.fromEntries(
          [["fill","background-color"],["ink","color"]].map(([name,property])=>[name,{
            default:null,
            parseHTML:(el:HTMLElement)=>colorHex(el.getAttribute("data-"+name)) || null,
            renderHTML:(a:Record<string,unknown>)=>colorHex(a[name])?{["data-"+name]:a[name],style:property+":"+a[name]}:{},
          }])
        )}];
      }
    })] : []),
    actionNode(false,letter),
    actionNode(true),
  ];
}
