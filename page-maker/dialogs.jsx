import {
  downloadFile,
  exportCover,
  exportGif,
  exportImages,
} from "./downloads.jsx";
import { hasLocalChanges, TeamLibrary } from "./sharing.jsx";
import {
  React,
  listProjects,
  coverOutputs,
  newId,
  plainText,
  createBlock,
  blockTypes,
  parseProject,
  promoText,
  Copy,
  Download,
  Trash,
} from "./runtime.jsx";
import { BlockPreview } from "./blocks.jsx";
import { IconButton } from "./fields.jsx";
import { VideoEditor } from "./video.jsx";
import { createProject } from "./templates.jsx";
import { exampleFrom } from "./project-template.mjs";
const lastProjectKey = `lecture-page-maker:last`,
  MemoBlock = React.memo(BlockPreview),
  no = (e) =>
    e.type === `cover` ||
    e.type === `title` ||
    e.type === `hero` ||
    e.type === `promo` ||
    e.type === `hook` ||
    e.type === `teacher`,
  ro = (e) => {
    let t = e.data;
    return e.type === `price` ||
      e.type === `benefits` ||
      e.type === `gifts` ||
      e.type === `curriculum`
      ? `${e.data.items.length}개`
      : e.type === `calendar`
        ? e.data.months.map((e) => e.month + `월`).join(`, `)
        : e.type === `promo`
          ? plainText(promoText(e, `line1`) + ` ` + promoText(e, `line2`))
          : (t.title || t.lines || t.text || t.caption || ``)
              .split(
                `
`,
              )
              .map(plainText)
              .join(` `)
              .replaceAll(
                `
`,
                ` `,
              );
  };
function Dialog({ title, onClose, children }) {
  let r = React.useRef(null);
  return (
    React.useEffect(() => {
      let e = r.current;
      return (e.showModal(), () => e.close());
    }, []),
    (
      <dialog
        ref={r}
        aria-label={title}
        onCancel={(e) => {
          (e.preventDefault(), onClose());
        }}
        onClick={(e) => {
          e.target === r.current && onClose();
        }}
      >
        <div className={`dialog`}>
          <h2>{title}</h2>
          {children}
        </div>
      </dialog>
    )
  );
}
function ExportDialog({ project, onClose }) {
  let [n, r] = React.useState({
      format: `png`,
      scale: 1,
      split: `one`,
    }),
    [i, a] = React.useState({}),
    o = async () => {
      a({
        busy: `준비 중`,
      });
      try {
        (await exportImages(project, n, (e) =>
          a({
            busy: e,
          }),
        ),
          a({
            done: true,
          }));
      } catch (e) {
        a({
          error: e.message || `이미지를 만들지 못했습니다.`,
        });
      }
    },
    s = (e, t, o) => (
      <div className={`field`}>
        <div className={`field-head`}>
          <span>{t}</span>
        </div>
        <div className={`seg`} role={`group`} aria-label={t}>
          {o.map(([t, o]) => (
            <button
              type={`button`}
              disabled={!!i.busy}
              aria-pressed={n[e] === t}
              onClick={() => {
                (r({
                  ...n,
                  [e]: t,
                }),
                  a({}));
              }}
              key={o}
            >
              {o}
            </button>
          ))}
        </div>
      </div>
    );
  return (
    <Dialog
      title={`이미지로 저장`}
      onClose={() => {
        i.busy || onClose();
      }}
    >
      {s(`split`, `나누기`, [
        [`one`, `한 장으로`],
        [`gif`, `GIF + 이미지`],
        [`blocks`, `블록별`],
      ])}
      {s(`scale`, `가로 크기`, [
        [1, `860px`],
        [2, `1720px (고화질)`],
      ])}
      {s(`format`, `파일 형식`, [
        [`png`, `PNG`],
        [`jpg`, `JPG (작은 용량)`],
      ])}
      <p role={`status`} className={i.error ? `error` : `hint`}>
        {i.error ??
          i.busy ??
          (i.done
            ? `저장했습니다. 다운로드 폴더를 확인하세요.`
            : (n.split === `one`
                ? `움직이는 섹션은 멈춘 장면으로 들어갑니다.`
                : n.split === `gif`
                  ? `움직이는 섹션은 GIF(가로 860px)로, 나머지는 이어 붙인 이미지로 만들어 순서대로 번호를 붙여 ZIP에 담습니다.`
                  : `블록마다 이미지 한 장씩 ZIP에 담습니다.`) +
              (project.blocks.some((e) => e.type === `cover` && !e.hidden)
                ? n.split === `one`
                  ? ` 대표이미지는 합치지 않고, 상세페이지 이미지와 함께 ZIP에 따로 담습니다.`
                  : ` 대표이미지는 따로 담습니다.`
                : ``))}
      </p>
      <div className={`dialog-actions`}>
        <button
          type={`button`}
          className={`btn`}
          disabled={!!i.busy}
          onClick={onClose}
        >{`닫기`}</button>
        <button
          type={`button`}
          className={`btn primary`}
          disabled={!!i.busy}
          onClick={o}
        >
          {i.busy ? `만드는 중` : `저장`}
        </button>
      </div>
    </Dialog>
  );
}
function GifDialog({ project, block, onClose }) {
  let [r, i] = React.useState(860),
    [a, o] = React.useState({});
  return (
    <Dialog
      title={`${blockTypes[block.type].name} GIF로 저장`}
      onClose={() => {
        a.busy || onClose();
      }}
    >
      <div className={`field`}>
        <div className={`field-head`}>
          <span>{`가로 크기`}</span>
        </div>
        <div className={`seg`} role={`group`} aria-label={`가로 크기`}>
          {[
            [860, `860px`],
            [640, `640px`],
            [480, `480px (작은 용량)`],
          ].map(([e, t]) => (
            <button
              type={`button`}
              disabled={!!a.busy}
              aria-pressed={r === e}
              onClick={() => {
                (i(e), o({}));
              }}
              key={e}
            >
              {t}
            </button>
          ))}
        </div>
      </div>
      <p role={`status`} className={a.error ? `error` : `hint`}>
        {a.error ?? a.busy ?? a.done ?? `약 3초 동안 움직이고 계속 반복됩니다.`}
      </p>
      <div className={`dialog-actions`}>
        <button
          type={`button`}
          className={`btn`}
          disabled={!!a.busy}
          onClick={onClose}
        >{`닫기`}</button>
        <button
          type={`button`}
          className={`btn primary`}
          disabled={!!a.busy}
          onClick={async () => {
            o({
              busy: `준비 중`,
            });
            try {
              let n = await exportGif(project, block, r, (e) =>
                o({
                  busy: e,
                }),
              );
              o({
                done: `저장했습니다 (${(n / 1048576).toFixed(1)}MB). 다운로드 폴더를 확인하세요.`,
              });
            } catch (e) {
              o({
                error: e.message || `GIF를 만들지 못했습니다.`,
              });
            }
          }}
        >
          {a.busy ? `만드는 중` : `GIF 저장`}
        </button>
      </div>
    </Dialog>
  );
}
function CoverDialog({ project, block, onClose }) {
  let [r, i] = React.useState(1280),
    [a, o] = React.useState(`png`),
    [s, c] = React.useState(``),
    l = coverOutputs(block),
    d = (e) =>
      l.some((t) => !t.mobile && t.side === e && (!s || t.label === s)),
    f = d(`wide`),
    [p, m] = React.useState({}),
    h = async () => {
      m({
        busy: true,
      });
      try {
        (await exportCover(project, block, r, a, s),
          m({
            done: true,
          }));
      } catch (e) {
        m({
          error: e.message || `이미지를 만들지 못했습니다.`,
        });
      }
    };
  return (
    <Dialog
      title={`대표이미지 저장`}
      onClose={() => {
        p.busy || onClose();
      }}
    >
      {l.length > 1 && (
        <div className={`field`}>
          <div className={`field-head`}>
            <span>{`저장할 이미지`}</span>
          </div>
          <div
            className={`seg` + (l.length > 2 ? ` many` : ``)}
            role={`group`}
            aria-label={`저장할 이미지`}
          >
            {[``, ...l.map((e) => e.label)].map((e) => (
              <button
                type={`button`}
                disabled={p.busy}
                aria-pressed={s === e}
                onClick={() => {
                  (c(e), m({}));
                }}
                key={e}
              >
                {e || `전부 (${l.length}장)`}
              </button>
            ))}
          </div>
        </div>
      )}
      {f && (
        <div className={`field`}>
          <div className={`field-head`}>
            <span>{`가로 이미지 크기`}</span>
          </div>
          <div className={`seg`} role={`group`} aria-label={`가로 이미지 크기`}>
            {[
              [1280, `1280×720`],
              [1920, `1920×1080 (고화질)`],
            ].map(([e, t]) => (
              <button
                type={`button`}
                disabled={p.busy}
                aria-pressed={r === e}
                onClick={() => {
                  (i(e), m({}));
                }}
                key={e}
              >
                {t}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className={`field`}>
        <div className={`field-head`}>
          <span>{`파일 형식`}</span>
        </div>
        <div className={`seg`} role={`group`} aria-label={`파일 형식`}>
          {[
            [`png`, `PNG`],
            [`jpg`, `JPG (작은 용량)`],
          ].map(([e, t]) => (
            <button
              type={`button`}
              disabled={p.busy}
              aria-pressed={a === e}
              onClick={() => {
                (o(e), m({}));
              }}
              key={e}
            >
              {t}
            </button>
          ))}
        </div>
      </div>
      <p role={`status`} className={p.error ? `error` : `hint`}>
        {p.error ??
          (p.busy
            ? `만드는 중`
            : p.done
              ? `저장했습니다. 다운로드 폴더를 확인하세요.`
              : (s || l.length === 1
                  ? `이미지 한 장을 저장합니다.`
                  : `이미지마다 파일을 나눠 ZIP 하나에 담습니다.`) +
                (d(`tall`) ? ` 세로 이미지는 1080×1920입니다.` : ``) +
                (a === `png` &&
                (d(`strip`) || l.some((e) => e.mobile && (!s || e.label === s)))
                  ? ` 모바일용과 띠배너는 PNG가 5MB를 넘으면 JPG로 저장합니다.`
                  : ``))}
      </p>
      <div className={`dialog-actions`}>
        <button
          type={`button`}
          className={`btn`}
          disabled={p.busy}
          onClick={onClose}
        >{`닫기`}</button>
        <button
          type={`button`}
          className={`btn primary`}
          disabled={p.busy}
          onClick={h}
        >
          {p.busy ? `만드는 중` : `저장`}
        </button>
      </div>
    </Dialog>
  );
}
function VideoDialog({ project, onClose }) {
  let [n, r] = React.useState(false);
  return (
    <Dialog
      title={`동영상 만들기`}
      onClose={() => {
        n || onClose();
      }}
    >
      <VideoEditor
        project={project}
        summary={ro}
        onBusy={r}
        onClose={onClose}
      />
    </Dialog>
  );
}
function ProjectLibrary({ shared, current, onOpen, onDeleted, onClose, template }) {
  let [kf, skf] = React.useState(`all`),
    [a, o] = React.useState([]),
    [s, c] = React.useState(`mine`),
    [l, u] = React.useState(``),
    [d, f] = React.useState(``),
    p = React.useRef(null),
    m = () => listProjects().then(o, () => f(`저장된 목록을 읽지 못했습니다.`));
  React.useEffect(() => {
    m();
  }, []);
  let h = async (e) => {
    if (e)
      try {
        onOpen(parseProject(JSON.parse(await e.text())));
      } catch (e) {
        f(
          e instanceof SyntaxError
            ? `이 앱에서 내보낸 프로젝트 파일이 아닙니다.`
            : e.message,
        );
      }
  };
  return (
    <Dialog title={`내 상세페이지`} onClose={onClose}>
      {shared && (
        <div className={`seg`} role={`group`} aria-label={`보관 위치`}>
          <button
            type={`button`}
            aria-pressed={s === `mine`}
            onClick={() => c(`mine`)}
          >{`내 작업`}</button>
          <button
            type={`button`}
            aria-pressed={s === `team`}
            onClick={() => c(`team`)}
          >
            {`팀 공유함 `}
            {shared.list.length || ``}
          </button>
        </div>
      )}
      {s === `team` && shared ? (
        <React.Fragment>
          <TeamLibrary shared={shared} current={current} onOpen={onOpen} onDeleted={async id=>{await onDeleted(null,id);await m();}} />
          <div className={`dialog-actions`}>
            <button
              type={`button`}
              className={`btn`}
              onClick={onClose}
            >{`닫기`}</button>
          </div>
        </React.Fragment>
      ) : (
        <React.Fragment>
          <div className={`seg kinds`} role={`group`} aria-label={`강의 종류`}>
            {[
              [`all`, `전체`],
              [`page`, `상세페이지`],
              [`thumb`, `대표이미지`],
            ].map(([e, t]) => (
              <button
                type={`button`}
                aria-pressed={kf === e}
                onClick={() => skf(e)}
                key={e}
              >
                {t}
                {` `}
                <small>
                  {e === `all`
                    ? a.length
                    : a.filter(
                        (t) => (t.kind === `thumb` ? `thumb` : `page`) === e,
                      ).length}
                </small>
              </button>
            ))}
          </div>
          <ul className={`projects`}>
            {a
              .filter(
                (e) =>
                  kf === `all` ||
                  (e.kind === `thumb` ? `thumb` : `page`) === kf,
              )
              .map((i) => (
                <li key={i.id}>
                  <button
                    type={`button`}
                    className={`project`}
                    aria-current={i.id === current.id}
                    onClick={() => onOpen(i)}
                  >
                    <strong>
                      <span
                        className={
                          `kind-tag ` +
                          (i.kind === `thumb` ? `kt-thumb` : `kt-page`)
                        }
                      >
                        {i.kind === `thumb` ? `대표이미지` : `상세페이지`}
                      </span>
                      {i.name || `이름 없음`}
                    </strong>
                    <small>
                      {new Date(i.updatedAt).toLocaleString(`ko-KR`, {
                        dateStyle: `medium`,
                        timeStyle: `short`,
                      })}
                      {i.team && shared
                        ? hasLocalChanges(i)
                          ? ` · 공유함에 저장 안 함`
                          : ` · 공유됨`
                        : ``}
                    </small>
                  </button>
                  {l === i.id ? (
                    <React.Fragment>
                      <button
                        type={`button`}
                        className={`btn danger`}
                        onClick={async () => {
                          try {
                            (await onDeleted(i.id), await m());
                          } catch {
                            f(`삭제하지 못했습니다.`);
                          }
                          u(``);
                        }}
                      >{i.team ? "내 작업에서만 삭제" : "완전히 삭제"}</button>
                      <button
                        type={`button`}
                        className={`btn`}
                        onClick={() => u(``)}
                      >{`취소`}</button>
                    </React.Fragment>
                  ) : (
                    <React.Fragment>
                      <IconButton
                        label={`복제`}
                        onClick={() =>
                          onOpen({
                            ...structuredClone(i),
                            team: void 0,
                            id: newId(),
                            name: i.name + ` 사본`,
                            updatedAt: Date.now(),
                          })
                        }
                      >
                        <Copy size={15} />
                      </IconButton>
                      <IconButton
                        label={`파일로 내보내기`}
                        onClick={() =>
                          downloadFile(
                            new Blob([JSON.stringify(i)], {
                              type: `application/json`,
                            }),
                            (i.name || `상세페이지`) + `.json`,
                          ).catch((e) => f(e.message))
                        }
                      >
                        <Download size={15} />
                      </IconButton>
                      <IconButton label={`삭제`} onClick={() => u(i.id)}>
                        <Trash size={15} />
                      </IconButton>
                    </React.Fragment>
                  )}
                </li>
              ))}
          </ul>
          {d && (
            <p className={`error`} role={`alert`}>
              {d}
            </p>
          )}
          <div className={`dialog-actions start`}>
            <div className={`new-kinds`}>
              <div className={`new-kind nk-page`}>
                <span className={`kind-tag kt-page`}>{`상세페이지`}</span>
                <strong>{`강의 상세페이지`}</strong>
                <small>{`블록을 쌓아 긴 상세페이지 이미지와 GIF, 동영상을 만듭니다.`}</small>
                <div>
                  <button
                    type={`button`}
                    className={`btn`}
                    title={template?.name}
                    onClick={() => onOpen(template ? exampleFrom(template,newId) : createProject())}
                  >{`예시로 시작`}</button>
                  {template && <button type="button" className="btn" onClick={()=>onOpen(createProject())}>기본 예시</button>}
                  <button
                    type={`button`}
                    className={`btn`}
                    onClick={() =>
                      onOpen({
                        id: newId(),
                        name: `새 상세페이지`,
                        kind: `page`,
                        updatedAt: Date.now(),
                        blocks: [createBlock(`hero`, `blush`)],
                      })
                    }
                  >{`빈 페이지`}</button>
                </div>
              </div>
              <div className={`new-kind nk-thumb`}>
                <span className={`kind-tag kt-thumb`}>{`대표이미지`}</span>
                <strong>{`대표이미지 (썸네일)`}</strong>
                <small>{`가로, 세로, 모바일, 띠배너, OG 이미지를 한 번에 만듭니다.`}</small>
                <div>
                  <button
                    type={`button`}
                    className={`btn`}
                    onClick={() =>
                      onOpen({
                        id: newId(),
                        name: `새 대표이미지`,
                        kind: `thumb`,
                        updatedAt: Date.now(),
                        blocks: [createBlock(`cover`, `blush`)],
                      })
                    }
                  >{`새로 만들기`}</button>
                </div>
              </div>
            </div>
            <button
              type={`button`}
              className={`btn`}
              onClick={() => p.current.click()}
            >{`파일 불러오기`}</button>
            <input
              ref={p}
              type={`file`}
              accept={`.json,application/json`}
              hidden={true}
              onChange={(e) => {
                (h(e.target.files?.[0]), (e.target.value = ``));
              }}
            />
            <button
              type={`button`}
              className={`btn push`}
              onClick={onClose}
            >{`닫기`}</button>
          </div>
        </React.Fragment>
      )}
    </Dialog>
  );
}
export {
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
};
