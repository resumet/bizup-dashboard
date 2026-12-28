import {
  React,
  ReactClient,
  preload,
  listProjects,
  saveProject,
  deleteProject,
  newId,
  themes,
  inheritStyle,
  createBlock,
  blockContext,
  blockTypes,
  blockBackground,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  EyeOff,
  Eye,
  Film,
  FolderOpen,
  GripVertical,
  Plus,
  Redo2,
  Trash,
  Undo2,
  Users,
} from "./runtime.jsx";
import {
  sessionId,
  teamDatabase,
  teamSession,
  subscribeToPages,
  hasLocalChanges,
  useNames,
  ShareDialog,
} from "./sharing.jsx";
import {
  no,
  ro,
  lastProjectKey,
  MemoBlock,
  Dialog,
  ExportDialog,
  GifDialog,
  CoverDialog,
  VideoDialog,
  ProjectLibrary,
} from "./dialogs.jsx";
import { IconButton, BlockSettings } from "./fields.jsx";
import { createProject } from "./templates.jsx";
import { CourseImport } from "./course-import.jsx";
import { getTemplate, setTemplate, clearTemplate } from "./storage.js";
const notify = event => window.parent.postMessage("editor:"+event,location.origin);
let paddingDrag = null;
function Editor({ initial, unsaved }) {
  const [template,changeTemplate] = React.useState(null);
  const draft = React.useRef(unsaved ? initial.id : null);
  const teamNames = React.useRef([]);
  React.useEffect(()=>{getTemplate().then(changeTemplate).catch(()=>notify("template-failed"));},[]);
  let [project, setProject] = React.useState(initial),
    [lk, slk] = React.useState(null),
    lkn = useNames(lk?.by ? [lk.by] : []),
    projectRef = React.useRef(initial),
    historyRef = React.useRef({
      past: [],
      future: [],
      at: 0,
      key: ``,
    }),
    [selectedId, selectBlock] = React.useState(initial.blocks[0]?.id ?? ``),
    [saveStatus, setSaveStatus] = React.useState(unsaved ? "draft" : "saved"),
    [l, u] = React.useState(``),
    [d, f] = React.useState(null),
    [p, m] = React.useState(`page`),
    [h, g] = React.useState(null),
    [_, v] = React.useState(0.6),
    y = React.useRef(null),
    saveTimer = React.useRef(void 0),
    saveNow = React.useCallback(async (force=false) => {
      const current = projectRef.current;
      if (!force && !saveTimer.current) return true;
      (clearTimeout(saveTimer.current), (saveTimer.current = void 0));
      try {
        const name=await saveProject(current,draft.current===current.id,teamNames.current);
        if (current.id!==projectRef.current.id) return true;
        draft.current=null;
        if (name!==current.name && current.name===projectRef.current.name) {
          projectRef.current={...projectRef.current,name};
          setProject(projectRef.current);
        }
        localStorage.setItem(lastProjectKey,current.id);
        if (!saveTimer.current) setSaveStatus("saved");
        return true;
      } catch {
        setSaveStatus(`error`);
        return false;
      }
    }, []),
    updateProject = React.useCallback(
      (e) => {
        if (e.id!==projectRef.current.id) draft.current=e.id;
        ((projectRef.current = e),
          setProject(e),
          setSaveStatus(`saving`),
          clearTimeout(saveTimer.current),
          (saveTimer.current = window.setTimeout(saveNow, 400)));
      },
      [saveNow],
    ),
    recordChange = React.useCallback(
      (e, t = ``) => {
        let n = historyRef.current,
          a = Date.now();
        ((!t || t !== n.key || a - n.at > 800) &&
          (n.past = [...n.past.slice(-79), projectRef.current]),
          Object.assign(n, {
            future: [],
            at: a,
            key: t,
          }),
          updateProject({
            ...e(projectRef.current),
            updatedAt: a,
          }));
      },
      [updateProject],
    ),
    T = React.useCallback(
      (e = false) => {
        let t = historyRef.current,
          n = (e ? t.future : t.past).pop();
        n &&
          ((e ? t.past : t.future).push(projectRef.current),
          (t.key = ``),
          updateProject({
            ...n,
            team: projectRef.current.team,
            updatedAt: Date.now(),
          }));
      },
      [updateProject],
    );
  (React.useEffect(() => {
    let e = () => {},
      t = false,
      n = 0;
    return (
      teamSession.then((r) => {
        r &&
          !t &&
          (f({
            team: r,
            list: [],
            state: `loading`,
          }),
          (n = window.setTimeout(
            () =>
              f(
                (e) =>
                  e && {
                    ...e,
                    state: `slow`,
                  },
              ),
            1e4,
          )),
          (e = subscribeToPages(
            (e, t) => {
              (t && clearTimeout(n),
                f((n) => ({
                  team: r,
                  list: e,
                  state: t ? `ready` : (n?.state ?? `loading`),
                })));
            },
            () => {
              (clearTimeout(n),
                f(
                  (e) =>
                    e && {
                      ...e,
                      state: `lost`,
                    },
                ));
            },
          )));
      }),
      () => {
        ((t = true), clearTimeout(n), e());
      }
    );
  }, []),
    React.useEffect(() => {
      let e = () => {
        document.visibilityState === `hidden` && saveTimer.current && saveNow();
      };
      return (
        document.addEventListener(`visibilitychange`, e),
        () => document.removeEventListener(`visibilitychange`, e)
      );
    }, [saveNow]),
    React.useEffect(() => {
      let e = (e) => {
        if (!(e.ctrlKey || e.metaKey) || document.querySelector(`dialog[open]`))
          return;
        let t = e.key.toLowerCase();
        (t === `z` || t === `y`) &&
          (e.preventDefault(), T(t === `y` || e.shiftKey));
      };
      return (
        addEventListener(`keydown`, e),
        () => removeEventListener(`keydown`, e)
      );
    }, [T]),
    React.useLayoutEffect(() => {
      let e = y.current,
        t = new ResizeObserver(() => {
          e.clientWidth &&
            v(Math.min(1, Math.max(0.2, (e.clientWidth - 48) / 860)));
        });
      return (t.observe(e), () => t.disconnect());
    }, []));
  React.useEffect(() => {
    let e = project.team?.id,
      n = d?.team?.me;
    if (!e || !teamDatabase || !d?.team?.canWrite) {
      slk(null);
      return;
    }
    let r = false,
      i = 0,
      a = teamDatabase.doc(`editing/` + e),
      o = async (c) => {
        try {
          let s = await a.acquire({
            holder: sessionId,
            ttlMs: 12e4,
            data: {
              by: n,
              holder: sessionId,
              until: Date.now() + 12e4,
            },
          });
          if (r) return;
          if (s.acquired) {
            slk((e) =>
              e?.mine
                ? e
                : {
                    mine: true,
                  },
            );
            return;
          }
          clearInterval(i);
          let l = await a.get().catch(() => null);
          if (r) return;
          let u = l?.exists ? l.data() : {};
          slk({
            mine: false,
            by: String(u.by ?? ``),
            self: u.by === n,
            lost: !!c,
          });
        } catch {
          r || slk(null);
        }
      },
      s = () => {
        a.acquire({
          holder: sessionId,
          ttlMs: 1e3,
          data: {
            until: 0,
          },
        }).catch(() => {});
      };
    (o(false),
      (i = setInterval(() => o(true), 4e4)),
      addEventListener(`pagehide`, s));
    return () => {
      ((r = true), clearInterval(i), removeEventListener(`pagehide`, s), s());
    };
  }, [project.team?.id, d?.team?.me, !!d?.team?.canWrite]);
  React.useEffect(() => {
    let e = project.blocks.some((e) => e.type === `cover`);
    project.kind === `thumb`
      ? e ||
        recordChange((e) => ({
          ...e,
          blocks: [createBlock(`cover`, `blush`), ...e.blocks],
        }))
      : e &&
        recordChange((e) => ({
          ...e,
          blocks: e.blocks.filter((e) => e.type !== `cover`),
        }));
  }, [project.id, project.kind]);
  let { blocks: E } = project,
    D =
      project.team && d?.state === `ready`
        ? d.list.find((e) => e.id === project.team.id)
        : void 0,
    O = !!D && D.rev !== project.team.rev,
    k = E.findIndex((e) => e.id === selectedId),
    A = E[k],
    te = (e, t = ``) =>
      recordChange(
        (t) => ({
          ...t,
          blocks: e,
        }),
        t,
      ),
    re = (e) =>
      requestAnimationFrame(() =>
        document.getElementById(`b-` + e)?.scrollIntoView({
          block: `nearest`,
          behavior: matchMedia(`(prefers-reduced-motion: reduce)`).matches
            ? `auto`
            : `smooth`,
        }),
      ),
    ie = (e) => {
      (selectBlock(e), re(e));
    },
    ae = (e, t) => {
      let n = [...E];
      (n.splice(t, 0, ...n.splice(e, 1)), te(n), re(E[e].id));
    },
    oe = (e) => {
      let t = e === `hook` || e === `teacher`,
        n = createBlock(
          e,
          e === `promo`
            ? `neon`
            : t
              ? `white`
              : e === `premium`
                ? `navy`
                : e === `guide` || e === `gifts`
                  ? `orange`
                  : (A?.theme ?? `blush`),
        ),
        __acc =
          (e === `gifts` && (n.accent = `#ee3a2c`),
          e === `premium` && (n.accent = `#5ed3f3`)),
        r = E.findLastIndex((e, t) => t <= k && e.type === `curriculum`),
        i =
          e === `guide`
            ? r >= 0
              ? r
              : E.findIndex((e) => e.type === `curriculum`)
            : -1,
        a =
          e === `cover`
            ? 0
            : e === `promo`
              ? E.findLastIndex((e) => e.type === `cover`) + 1
              : t || k < 0
                ? E.length
                : k + 1;
      (te(E.toSpliced(i >= 0 ? i + 1 : a, 0, n)), u(``), ie(n.id));
    },
    ce = async (e, t = false, blank=false) => {
      ((t || e.id !== projectRef.current.id) &&
        (e.id !== projectRef.current.id && (await saveNow()),
        (historyRef.current = {
          past: [],
          future: [],
          at: 0,
          key: ``,
        }),
        (draft.current=e.id),
        (projectRef.current = e),
        setProject(e),
        selectBlock(e.blocks[0]?.id ?? ``),
        (y.current.scrollTop = 0),
        blank ? setSaveStatus("draft") : await saveNow(true)),
        u(``));
    },
    ue = async (id,sharedId) => {
      const targets = sharedId ? (await listProjects()).filter(p=>p.team?.id===sharedId).map(p=>p.id) : [id];
      const active=targets.includes(projectRef.current.id);
      if (active) {
        clearTimeout(saveTimer.current);
        saveTimer.current=undefined;
      }
      await Promise.all(targets.map(deleteProject));
      if (active) {
        localStorage.removeItem(lastProjectKey);
        const [next]=await listProjects();
        await ce(next ?? createProject(),true,!next);
        u("projects");
      }
      notify("deleted");
    },
    de =
      A?.type === `benefits` || A?.type === `curriculum`
        ? E.filter((e) => e.type === A.type && e.id !== A.id)
        : [],
    fe = de.length
      ? de.every(
          (e) =>
            JSON.stringify(inheritStyle(e, A)) ===
            JSON.stringify(inheritStyle(A, A)),
        )
        ? `same`
        : `differ`
      : `none`,
    pe = () => te(E.map((e) => (de.includes(e) ? inheritStyle(A, e) : e))),
    me = (e, t = `mark`, n = ``) =>
      te(
        E.map((r) =>
          r.type === `benefits`
            ? {
                ...r,
                data: {
                  ...r.data,
                  items: r.data.items.map((r) =>
                    t === `mark` || t === "mark2" || r.format === `pdf`
                      ? {
                          ...r,
                          [t]: e,
                          ...(t === `mockup`
                            ? {
                                mockupFont: n,
                              }
                            : {}),
                        }
                      : r,
                  ),
                },
              }
            : r,
        ),
      ),
    he = (e, t, n, i) => {
      projectRef.current.blocks.some((r) => r.id === e && r.data[t] === n) &&
        recordChange((n) => ({
          ...n,
          blocks: n.blocks.map((n) =>
            n.id === e
              ? {
                  ...n,
                  data: {
                    ...n.data,
                    [t]: i,
                  },
                }
              : n,
          ),
        }));
    };
  React.useEffect(()=>{teamNames.current=d?.list.map(page=>page.name) ?? [];},[d]);
  return (
    <div
      className={`app`}
      data-tab={p}
      data-lock={lk && !lk.mine ? `` : void 0}
      data-kind={project.kind === `thumb` ? `thumb` : `page`}
    >
      {lk && !lk.mine && (
        <div className={`lock-bar`} role={`status`}>
          <div>
            <b>
              {lk.self
                ? `다른 창에서 이 페이지를 편집하고 있습니다.`
                : `${lk.by ? lkn(lk.by) + `님이` : `팀원이`} 이 페이지를 편집하고 있습니다.`}
            </b>
            <span>
              {lk.lost
                ? `연결이 잠시 끊긴 사이 다른 사람이 편집을 시작해, 지금 화면은 보기 전용으로 바뀌었습니다.`
                : `편집이 끝날 때까지 보기만 할 수 있습니다.`}
            </span>
          </div>
          <button
            type={`button`}
            className={`btn`}
            onClick={() =>
              recordChange((e) => ({
                ...e,
                team: void 0,
                id: newId(),
                name: (e.name || `이름 없음`) + ` 사본`,
              }))
            }
          >{`복사본으로 편집`}</button>
          <button
            type={`button`}
            className={`btn`}
            onClick={() => {
              (saveNow(), u(`projects`));
            }}
          >{`팀 공유함에서 다시 열기`}</button>
        </div>
      )}
      <header className={`top`}>
        <button
          type={`button`}
          className={`btn`}
          onClick={() => {
            (saveNow(), u(`projects`));
          }}
        >
          <FolderOpen size={16} />
          <span>{`내 상세페이지`}</span>
        </button>
        <CourseImport project={project} template={template} locked={!!lk && !lk.mine} apply={async ({blocks,name,fresh,id})=>{
          if (fresh) {
            await ce({id:newId(),name,kind:"page",updatedAt:Date.now(),blocks:blocks.filter(b=>!b.courseSource)});
          } else if (lk && !lk.mine) {
            throw Error("다른 창에서 편집 중입니다.");
          }
          recordChange(current=>({...current,blocks}));
          const first = blocks.find(block=>block.courseSource?.id===id);
          if (first) ie(first.id);
          m("page");
          const saved = await saveNow();
          window.parent.postMessage(saved ? "editor:course-imported" : "editor:course-failed",location.origin);
          if (!saved) throw Error("상세페이지를 저장하지 못했습니다. 브라우저 저장 공간을 확인해 주세요.");
        }}/>
        <div className="project-title-row">
        <input
          className={`name`}
          aria-label={`상세페이지 이름`}
          title={project.name}
          disabled={!!lk && !lk.mine}
          onKeyDown={e=>{if(e.key==="Enter" && !e.nativeEvent.isComposing) e.currentTarget.nextElementSibling.click();}}
          value={project.name}
          onChange={(e) =>
            recordChange(
              (t) => ({
                ...t,
                name: e.target.value,
              }),
              `name`,
            )
          }
        />
        <button className="btn" disabled={!project.name.trim() || (!!lk && !lk.mine)} onClick={async()=>{
          notify(await saveNow(true) ? "name-saved" : "save-failed");
        }}>이름 저장</button>
        {project.kind!=="thumb" && <button className="btn" disabled={!!lk && !lk.mine} onClick={async()=>{
          try {
            if (!await saveNow(true)) throw Error();
            const {name,blocks}=projectRef.current;
            await setTemplate({name,blocks});
            changeTemplate({name,blocks});
            notify("template-saved");
          } catch {notify("template-failed");}
        }}>이 파일을 기본 템플릿으로 설정하기</button>}
        {template && project.kind!=="thumb" && <button className="btn" title={template.name} onClick={async()=>{
          try {await clearTemplate();changeTemplate(null);notify("template-cleared");}
          catch {notify("template-failed");}
        }}>기본 템플릿 해제</button>}
        </div>
        <span
          className={
            `kind-tag big ` +
            (project.kind === `thumb` ? `kt-thumb` : `kt-page`)
          }
        >
          {project.kind === `thumb` ? `대표이미지` : `상세페이지`}
        </span>
        <span className={`status ` + saveStatus} role={`status`}>
          {saveStatus === "draft" ? "새 문서" : saveStatus === `saved`
            ? `저장됨`
            : saveStatus === `saving`
              ? `저장 중`
              : `저장 실패`}
        </span>
        {lk?.mine && (
          <span
            className={`lock-mine`}
            title={`내가 이 페이지를 열어 둔 동안 팀원은 공유함의 이 페이지를 고칠 수 없습니다.`}
          >{`편집 중 · 팀원 잠김`}</span>
        )}
        {O && (
          <button
            type={`button`}
            className={`btn notice`}
            onClick={() => {
              (saveNow(), u(`projects`));
            }}
          >
            <span>{`팀원이 `}</span>
            {`새로 저장함`}
          </button>
        )}
        {d?.team.canWrite && !(lk && !lk.mine) && (
          <button
            type={`button`}
            className={`btn share`}
            aria-label={
              project.team
                ? hasLocalChanges(project) || !D
                  ? `공유함에 저장`
                  : `공유됨`
                : `팀에 공유`
            }
            disabled={!!project.team && !hasLocalChanges(project) && !!D}
            onClick={() => u(`share`)}
          >
            <Users size={16} />
            <span>
              {project.team
                ? hasLocalChanges(project) || !D
                  ? `공유함에 저장`
                  : `공유됨`
                : `팀에 공유`}
            </span>
          </button>
        )}
        <span className={`push`} />
        <IconButton
          label={`실행 취소 (Ctrl+Z)`}
          disabled={!historyRef.current.past.length}
          onClick={() => T()}
        >
          <Undo2 size={17} />
        </IconButton>
        <IconButton
          label={`다시 실행 (Ctrl+Y)`}
          disabled={!historyRef.current.future.length}
          onClick={() => T(true)}
        >
          <Redo2 size={17} />
        </IconButton>
        {project.kind !== `thumb` && (
          <button
            type={`button`}
            className={`btn video`}
            aria-label={`동영상 만들기`}
            onClick={() => u(`video`)}
          >
            <Film size={16} />
            <span>{`동영상`}</span>
          </button>
        )}
        <button
          type={`button`}
          className={`btn primary`}
          onClick={() => {
            if (project.kind === `thumb`) {
              let e = E.find((e) => e.type === `cover`);
              e && (selectBlock(e.id), u(`cover`));
            } else u(`export`);
          }}
        >
          <Download size={16} />
          {project.kind === `thumb` ? `대표이미지 저장` : `이미지로 저장`}
        </button>
      </header>
      <nav className={`tabs`} aria-label={`화면 전환`}>
        {[
          [`list`, `블록`],
          [`page`, `미리보기`],
          [`form`, `편집`],
        ].map(([e, t]) => (
          <button
            type={`button`}
            aria-pressed={p === e}
            onClick={() => m(e)}
            key={e}
          >
            {t}
          </button>
        ))}
      </nav>
      <aside className={`list`} aria-label={`블록 목록`}>
        <ol>
          {E.map((e, t) => (
            <li
              data-i={t}
              className={
                (e.id === selectedId ? `on ` : ``) +
                (e.hidden ? `off ` : ``) +
                (no(e) && t ? `section ` : ``) +
                (h?.id === e.id ? `moving ` : ``) +
                (h?.over === t
                  ? t > E.findIndex((e) => e.id === h.id)
                    ? `below`
                    : `above`
                  : ``)
              }
              key={e.id}
            >
              <span
                className={`grip`}
                title={`끌어서 순서 바꾸기`}
                onPointerDown={(t) => {
                  (t.preventDefault(),
                    t.currentTarget.setPointerCapture(t.pointerId),
                    g({
                      id: e.id,
                      over: -1,
                    }));
                }}
                onPointerMove={(e) => {
                  if (!h) return;
                  let n = document
                      .elementFromPoint(e.clientX, e.clientY)
                      ?.closest(`.list li`),
                    r = n && +n.dataset.i !== t ? +n.dataset.i : -1;
                  r !== h.over &&
                    g({
                      ...h,
                      over: r,
                    });
                }}
                onPointerUp={() => {
                  (h && h.over >= 0 && ae(t, h.over), g(null));
                }}
                onPointerCancel={() => g(null)}
              >
                <GripVertical size={14} aria-hidden={true} />
              </span>
              <button
                type={`button`}
                className={`row`}
                aria-current={e.id === selectedId}
                onClick={() => ie(e.id)}
              >
                <i
                  style={{
                    background: blockBackground(e),
                    borderColor: e.accent || themes[e.theme].accent,
                  }}
                />
                <span>
                  <strong>{blockTypes[e.type].name}</strong>
                  <small>{ro(e)}</small>
                </span>
              </button>
              <IconButton
                label={e.hidden ? `다시 보이기` : `숨기기`}
                onClick={() =>
                  te(
                    E.with(t, {
                      ...e,
                      hidden: !e.hidden,
                    }),
                  )
                }
              >
                {e.hidden ? <EyeOff size={15} /> : <Eye size={15} />}
              </IconButton>
            </li>
          ))}
        </ol>
        <button type={`button`} className={`btn wide`} onClick={() => u(`add`)}>
          <Plus size={16} />
          {`블록 추가`}
        </button>
      </aside>
      <main className={`stage`} ref={y}>
        <div
          className={`page`}
          style={{
            zoom: _,
          }}
        >
          {E.map(
            (e) =>
              !e.hidden && (
                <div
                  id={`b-` + e.id}
                  className={
                    `pick` +
                    (e.type === `cover` ? ` apart` : ``) +
                    (e.id === selectedId ? ` on` : ``)
                  }
                  onClick={() => {
                    (selectBlock(e.id), m(`form`));
                  }}
                  key={e.id}
                >
                  {[
                    <MemoBlock block={e} live={true} {...blockContext(E, e)} />,
                    e.type !== `cover` &&
                      e.type !== `promo` &&
                      [
                        [`padTop`, `top`, `위 여백`],
                        [`padBottom`, `bot`, `아래 여백`],
                      ].flatMap(([t, n, r]) => [
                        <span
                          className={
                            `pad-h ` +
                            n +
                            (paddingDrag?.id === e.id && paddingDrag.key === t
                              ? ` drag`
                              : ``)
                          }
                          style={{
                            zoom: 1 / (_ || 1),
                          }}
                          title={`끌어서 ${r} 조절`}
                          onClick={(e) => e.stopPropagation()}
                          onPointerDown={(n) => {
                            (n.preventDefault(),
                              n.stopPropagation(),
                              n.currentTarget.setPointerCapture(n.pointerId),
                              (paddingDrag = {
                                id: e.id,
                                key: t,
                                y: n.clientY,
                                v: e[t] ?? 0,
                                link: !!e.padLink,
                              }));
                          }}
                          onPointerMove={(e) => {
                            if (!paddingDrag) return;
                            let t = paddingDrag,
                              n = Math.max(
                                0,
                                Math.min(
                                  200,
                                  Math.round(
                                    (t.v + (e.clientY - t.y) / (_ || 1)) / 5,
                                  ) * 5,
                                ),
                              );
                            recordChange(
                              (e) => ({
                                ...e,
                                blocks: e.blocks.map((e) =>
                                  e.id === t.id
                                    ? {
                                        ...e,
                                        ...(t.link
                                          ? {
                                              padTop: n,
                                              padBottom: n,
                                            }
                                          : {
                                              [t.key]: n,
                                            }),
                                      }
                                    : e,
                                ),
                              }),
                              t.id,
                            );
                          }}
                          onPointerUp={() => {
                            ((paddingDrag = null),
                              recordChange(
                                (e) => ({
                                  ...e,
                                }),
                                e.id,
                              ));
                          }}
                          onPointerCancel={() => {
                            paddingDrag = null;
                          }}
                          key={n}
                        >{`${r} ${e[t] ?? 0}`}</span>,
                        <i
                          className={`pad-z ` + n}
                          style={{
                            height: e[t] ?? 0,
                          }}
                          key={n + `z`}
                        />,
                      ]),
                  ]}
                </div>
              ),
          )}
          {!E.some((e) => !e.hidden) && (
            <p
              className={`blank`}
            >{`보이는 블록이 없습니다. 블록을 추가해 주세요.`}</p>
          )}
        </div>
      </main>
      <aside className={`side`} aria-label={`블록 편집`}>
        {A ? (
          <React.Fragment>
            <div className={`tools`}>
              <IconButton
                label={`블록 위로`}
                disabled={k === 0}
                onClick={() => ae(k, k - 1)}
              >
                <ChevronUp size={17} />
              </IconButton>
              <IconButton
                label={`블록 아래로`}
                disabled={k === E.length - 1}
                onClick={() => ae(k, k + 1)}
              >
                <ChevronDown size={17} />
              </IconButton>
              <IconButton
                label={`블록 복제`}
                onClick={() => {
                  let e = {
                    ...structuredClone(A),
                    id: newId(),
                  };
                  (te(E.toSpliced(k + 1, 0, e)), ie(e.id));
                }}
              >
                <Copy size={16} />
              </IconButton>
              <IconButton
                label={`블록 삭제`}
                onClick={() => {
                  let e = E.toSpliced(k, 1);
                  (te(e), selectBlock(e[Math.min(k, e.length - 1)]?.id ?? ``));
                }}
              >
                <Trash size={16} />
              </IconButton>
            </div>
            <BlockSettings
              block={A}
              blocks={E}
              onChange={(e) =>
                recordChange(
                  (t) => ({
                    ...t,
                    blocks: t.blocks.map((t) => (t.id === e.id ? e : t)),
                  }),
                  e.id,
                )
              }
              onThemeSection={() => {
                let e = k,
                  t = k + 1;
                for (; e > 0 && !no(E[e]);) e--;
                for (; t < E.length && !no(E[t]);) t++;
                te(
                  E.map((n, r) =>
                    r >= e && r < t
                      ? {
                          ...n,
                          theme: A.theme,
                          accent: A.accent,
                          grad: A.grad,
                        }
                      : n,
                  ),
                );
              }}
              {...blockContext(E, A)}
              bulk={fe}
              onBulk={pe}
              onMarkAll={me}
              onSwap={he}
              onCover={() => u(`cover`)}
              onGif={() => u(`gif`)}
              key={A.id}
            />
          </React.Fragment>
        ) : (
          <p className={`blank`}>{`편집할 블록을 선택하세요.`}</p>
        )}
      </aside>
      {l === `gif` && A && (
        <GifDialog project={project} block={A} onClose={() => u(``)} />
      )}
      {l === `video` && <VideoDialog project={project} onClose={() => u(``)} />}
      {l === `cover` &&
        (A?.type === `cover` ? A : E.find((e) => e.type === `cover`)) && (
          <CoverDialog
            project={project}
            block={A?.type === `cover` ? A : E.find((e) => e.type === `cover`)}
            onClose={() => u(``)}
          />
        )}
      {l === `export` && (
        <ExportDialog project={project} onClose={() => u(``)} />
      )}
      {l === `share` && d && (
        <Dialog
          title={project.team ? `공유함에 저장` : `팀에 공유`}
          onClose={() => u(``)}
        >
          <ShareDialog
            shared={d}
            project={project}
            onClose={() => u(``)}
            onSaved={(e) => {
              projectRef.current.id === project.id &&
                ((projectRef.current = {
                  ...projectRef.current,
                  team: e,
                }),
                setProject(projectRef.current),
                saveNow(true));
            }}
          />
        </Dialog>
      )}
      {l === `projects` && (
        <ProjectLibrary
          template={template}
          current={project}
          shared={d}
          onOpen={(e, t) => void ce(e, t)}
          onDeleted={ue}
          onClose={() => u(``)}
        />
      )}
      {l === `add` && (
        <Dialog title={`블록 추가`} onClose={() => u(``)}>
          <div className={`add-grid`}>
            {Object.keys(blockTypes)
              .filter((e) => e !== `cover`)
              .map((e) => (
                <button type={`button`} onClick={() => oe(e)} key={e}>
                  <strong>{blockTypes[e].name}</strong>
                  <small>{blockTypes[e].desc}</small>
                </button>
              ))}
          </div>
          <div className={`dialog-actions`}>
            <button
              type={`button`}
              className={`btn`}
              onClick={() => u(``)}
            >{`닫기`}</button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
function App() {
  let [e, t] = React.useState(null);
  return (
    React.useEffect(() => {
      let e = true;
      return (
        listProjects()
          .catch(() => [])
          .then((n) => {
            e &&
              t({initial:n.find((e) => e.id === localStorage.getItem(lastProjectKey)) ??
                  n[0] ?? createProject(),unsaved:!n.length});
          }),
        () => {
          e = false;
        }
      );
    }, []),
    e ? <Editor {...e} /> : null
  );
}
(await Promise.allSettled([
  preload(
    () => Promise.resolve({}),
    ["./pretendardvariable-Cf4Xs1th.css"],
    import.meta.url,
  ),
  preload(
    () => Promise.resolve({}),
    ["./bagel-fat-one-C2smiQti.css"],
    import.meta.url,
  ),
  preload(
    () => Promise.resolve({}),
    ["./nanum-brush-script-BrzQdh2d.css"],
    import.meta.url,
  ),
  preload(
    () => Promise.resolve({}),
    ["./black-han-sans-MLbg_Qmi.css"],
    import.meta.url,
  ),
  preload(
    () => Promise.resolve({}),
    ["./hahmlet-B7XH5dMF.css"],
    import.meta.url,
  ),
]),
  ReactClient.createRoot(document.getElementById(`root`)).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  ));
