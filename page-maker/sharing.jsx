import { hostBridge } from "./downloads.jsx";
import { React, listProjects, newId, parseProject, Trash } from "./runtime.jsx";
import { IconButton } from "./fields.jsx";
var chunkSize = 18e4,
  maxChunks = 120,
  sessionId = await tabSession(),
  teamDatabase = null,
  teamUser = null,
  readMetadata = (e, t) =>
    t && typeof t.rev == `string` && typeof t.parts == `number`
      ? {
          id: e,
          name: String(t.name ?? ``),
          rev: t.rev,
          parts: t.parts,
          by: String(t.by ?? ``),
          editedBy: String(t.editedBy ?? ``),
          updatedAt: Number(t.updatedAt) || 0,
        }
      : null,
  teamSession = (async () => {
    if (!hostBridge) return null;
    let [e, t] = await Promise.all([
      hostBridge.use(`db`).catch(() => null),
      hostBridge.use(`user`).catch(() => null),
    ]);
    return (
      (teamDatabase = e),
      (teamUser = t),
      teamDatabase
        ? {
            me: (await teamUser?.id()) ?? ``,
            canWrite: (await teamUser?.can(`data.write`)) !== false,
            canEdit: (await teamUser?.canEdit()) ?? false,
          }
        : null
    );
  })();
async function tabSession() {
  const key = "lecture-page-maker:holder";
  const previous = sessionStorage.getItem(key);
  // An iframe reports "navigate" even on a dashboard reload. A duplicated
  // tab can copy sessionStorage, but cannot claim the original tab's lock.
  let id = previous || newId();
  if (navigator.locks) {
    const claim = holder => new Promise((resolve,reject)=>{
      navigator.locks.request(key+":"+holder,{ifAvailable:true},lock=>{
        resolve(!!lock);
        if (lock) return new Promise(release=>window.addEventListener("pagehide",release,{once:true}));
      }).catch(reject);
    });
    if (!await claim(id)) {
      id=newId();
      await claim(id);
    }
  } else if (previous && window.top.performance.getEntriesByType("navigation")[0]?.type!=="reload") {
    id=newId();
  }
  sessionStorage.setItem(key,id);
  return id;
}
async function resolveNames(e) {
  let t = [...new Set(e.filter(Boolean))],
    n = teamUser && t.length ? await teamUser.profiles(t) : {};
  return Object.fromEntries(t.map((e) => [e, n[e]?.name || `팀원`]));
}
function subscribeToPages(e, t) {
  return teamDatabase.collection(`pages`).onSnapshot(
    (t) =>
      e(
        t.docs
          .map((e) => readMetadata(e.id, e.data()))
          .filter((e) => e !== null)
          .sort((e, t) => t.updatedAt - e.updatedAt),
        !t.metadata.fromCache,
      ),
    t,
  );
}
var errorCode = (e) => e?.code ?? ``,
  errorMessages = {
    invalid_argument: `공유함에 저장할 권한이 없습니다. 이 편집기를 공유한 사람에게 참여자(Contributor) 권한을 요청해 주세요.`,
    quota_exceeded: `팀 공유함이 가득 찼습니다. 쓰지 않는 페이지를 삭제한 뒤 다시 시도해 주세요.`,
    resource_exhausted: `요청이 많아 잠시 멈췄습니다. 조금 뒤 다시 시도해 주세요.`,
  },
  ua = (e) =>
    errorCode(e)
      ? Error(
          errorMessages[errorCode(e)] ??
            `팀 공유함에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.`,
        )
      : e;
async function withRetry(e) {
  for (let t = 0; ; t++)
    try {
      return await e();
    } catch (e) {
      if (
        t >= 4 ||
        ![`unavailable`, `resource_exhausted`].includes(errorCode(e))
      )
        throw e;
      await new Promise((e) =>
        setTimeout(e, 500 * 2 ** t + Math.random() * 300),
      );
    }
}
async function getLatestPage(e) {
  let t = await withRetry(() => teamDatabase.doc(`pages/` + e).get());
  if (t.metadata?.fromCache)
    throw Error(
      `팀 공유함의 최신 내용을 확인하지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.`,
    );
  return t.exists ? readMetadata(e, t.data()) : null;
}
var partRef = (e, t, n) => teamDatabase.doc(`pages/${e}/parts/${t}-${n}`),
  deleteParts = async (e, t, n) => {
    for (let r = 0; r < n; r++)
      await partRef(e, t, r)
        .delete()
        .catch(() => {});
  };
async function encodeProject(e) {
  let t = new Blob([
      JSON.stringify({
        name: e.name,
        kind: e.kind === `thumb` ? `thumb` : `page`,
        blocks: e.blocks,
      }),
    ])
      .stream()
      .pipeThrough(new CompressionStream(`gzip`)),
    n = new Uint8Array(await new Response(t).arrayBuffer()),
    r = ``;
  for (let e = 0; e < n.length; e += 3e4)
    r += btoa(String.fromCharCode(...n.subarray(e, e + 3e4)));
  return Array.from(
    {
      length: Math.ceil(r.length / chunkSize),
    },
    (e, t) => r.slice(t * chunkSize, (t + 1) * chunkSize),
  );
}
async function decodeProject(e) {
  let t = Uint8Array.from(atob(e), (e) => e.charCodeAt(0));
  return parseProject(
    JSON.parse(
      await new Response(
        new Blob([t]).stream().pipeThrough(new DecompressionStream(`gzip`)),
      ).text(),
    ),
  );
}
async function publishProject(e, t, n, r) {
  let i = n === `new` || !e.team ? newId() : e.team.id;
  try {
    let a = await encodeProject(e);
    if (a.length > maxChunks)
      throw Error(
        `사진이 많아 공유함에 담기에는 너무 큽니다. 사진을 줄이거나 파일로 내보내 주세요.`,
      );
    if (e.team && n !== `new`) {
      let q = await withRetry(() =>
        teamDatabase.doc(`editing/` + i).acquire({
          holder: sessionId,
          ttlMs: 12e4,
          data: {
            by: t,
            holder: sessionId,
            until: Date.now() + 12e4,
          },
        }),
      );
      if (!q.acquired)
        throw Error(
          `다른 팀원이 이 페이지를 편집하고 있어 공유함에 저장할 수 없습니다. 편집이 끝난 뒤 최신 내용을 다시 열거나, 복사본으로 따로 공유해 주세요.`,
        );
    }
    let o = teamDatabase.doc(`locks/` + i),
      s = async (e = 6e4) => {
        if (
          !(
            await withRetry(() =>
              o.acquire({
                holder: sessionId,
                ttlMs: e,
              }),
            )
          ).acquired
        )
          throw Error(
            `다른 팀원이 지금 이 페이지를 저장하고 있습니다. 잠시 후 다시 시도해 주세요.`,
          );
      };
    await s();
    let c = newId(),
      l = 0,
      u = false;
    try {
      let o = await getLatestPage(i);
      if (n === `check` && e.team && o?.rev !== e.team.rev)
        return {
          ok: false,
          now: o,
        };
      for (; l < a.length; l++)
        (r(`공유함에 저장 중 ${Math.round((l / a.length) * 100)}%`),
          l && l % 10 == 0 && (await s()),
          await withRetry(() =>
            partRef(i, c, l).set({
              text: a[l],
            }),
          ));
      return (
        await s(),
        await withRetry(() =>
          teamDatabase.doc(`pages/` + i).set({
            name: e.name,
            rev: c,
            parts: a.length,
            by: o?.by || t,
            editedBy: t,
            updatedAt: Date.now(),
          }),
        ),
        (u = true),
        o && deleteParts(i, o.rev, o.parts),
        {
          ok: true,
          team: {
            id: i,
            rev: c,
            at: e.updatedAt,
          },
        }
      );
    } finally {
      (!u && l && deleteParts(i, c, l + 1),
        o
          .acquire({
            holder: sessionId,
            ttlMs: 1e3,
          })
          .catch(() => {}));
    }
  } catch (e) {
    throw ua(e);
  }
}
async function openSharedPage(e, t) {
  try {
    for (let n = 0; n < 3; n++) {
      let n = await getLatestPage(e);
      if (!n) throw Error(`공유함에서 삭제된 페이지입니다.`);
      let r = [];
      for (let i = 0; i < n.parts; i++) {
        t(`불러오는 중 ${Math.round((i / n.parts) * 100)}%`);
        let a = await withRetry(() => partRef(e, n.rev, i).get());
        if (!a.exists) break;
        r.push(String(a.data().text));
      }
      if (r.length < n.parts) continue;
      let i = await decodeProject(r.join(``));
      return {
        ...i,
        team: {
          id: e,
          rev: n.rev,
          at: i.updatedAt,
        },
      };
    }
    throw Error(`페이지를 끝까지 읽지 못했습니다. 잠시 후 다시 시도해 주세요.`);
  } catch (e) {
    throw ua(e);
  }
}
async function deleteSharedPage(e) {
  try {
    let t = await getLatestPage(e);
    (await withRetry(() => teamDatabase.doc(`pages/` + e).delete()),
      t && (await deleteParts(e, t.rev, t.parts)),
      await teamDatabase
        .doc(`locks/` + e)
        .delete()
        .catch(() => {}));
  } catch (e) {
    throw ua(e);
  }
}
var ba = (e) =>
    new Date(e).toLocaleString(`ko-KR`, {
      dateStyle: `medium`,
      timeStyle: `short`,
    }),
  hasLocalChanges = (e) => !!e.team && e.updatedAt !== e.team.at;
function useNames(e) {
  let [t, n] = React.useState({}),
    r = [...new Set(e)].sort().join();
  return (
    React.useEffect(() => {
      let e = true;
      return (
        resolveNames(r.split(`,`)).then((t) => {
          e && n(t);
        }),
        () => {
          e = false;
        }
      );
    }, [r]),
    (e) => t[e] ?? `팀원`
  );
}
function TeamLibrary({ shared, current, onOpen, onDeleted }) {
  let { team: r, list: i, state: a } = shared,
    [ed, sed] = React.useState({}),
    [o, s] = React.useState(``),
    [c, l] = React.useState(``),
    [u, d] = React.useState(null),
    f = useNames([
      ...i.map((e) => e.editedBy),
      ...Object.values(ed).map((e) => String(e?.by ?? ``)),
    ]),
    lv = (e) => {
      let t = ed[e.id];
      return t && t.until > Date.now() && t.holder !== sessionId ? t : null;
    },
    p = async (e) => {
      (l(``), s(`불러오는 중`));
      try {
        await e();
      } catch (e) {
        l(e.message);
      }
      s(``);
    },
    m = async (e, t) => {
      let r = await openSharedPage(e.id, s);
      onOpen(
        t
          ? {
              ...r,
              id: t.id,
            }
          : r,
        true,
      );
    },
    h = (e) =>
      p(async () => {
        let r = (await listProjects()).filter((t) => t.team?.id === e.id),
          i =
            current.team?.id === e.id
              ? [current, ...r.filter((e) => e.id !== current.id)]
              : r,
          a = i.find((t) => t.team.rev === e.rev) ?? i[0];
        return a
          ? a.team.rev === e.rev
            ? onOpen(a)
            : hasLocalChanges(a)
              ? d({
                  kind: `mine`,
                  id: e.id,
                  mine: a,
                })
              : m(e, a)
          : m(e);
      });
  React.useEffect(() => {
    if (!teamDatabase) return;
    let e = setInterval(
      () =>
        sed((e) => ({
          ...e,
        })),
      3e4,
    );
    try {
      let t = teamDatabase.collection(`editing`).onSnapshot(
        (e) => sed(Object.fromEntries(e.docs.map((e) => [e.id, e.data()]))),
        () => {},
      );
      return () => {
        (clearInterval(e), t());
      };
    } catch {
      return () => clearInterval(e);
    }
  }, []);
  return (
    <React.Fragment>
      <ul className={`projects`}>
        {i.map((e) => (
          <li className={u?.id === e.id ? `asking` : ``} key={e.id}>
            <button
              type={`button`}
              className={`project`}
              disabled={!!o}
              aria-current={current.team?.id === e.id}
              onClick={() =>
                void (lv(e) && u?.id !== e.id
                  ? d({
                      kind: `locked`,
                      id: e.id,
                    })
                  : h(e))
              }
            >
              <strong>{e.name || `이름 없음`}</strong>
              <small>
                {f(e.editedBy)}
                {` · `}
                {ba(e.updatedAt)}
                {` 저장`}
                {lv(e) && (
                  <em className={`editing-now`}>
                    {lv(e).by === r.me
                      ? `다른 창에서 편집 중`
                      : `${f(lv(e).by)}님 편집 중`}
                  </em>
                )}
              </small>
            </button>
            {u?.id === e.id && u.kind === `delete` ? (
              <React.Fragment>
                <button
                  type={`button`}
                  className={`btn danger`}
                  disabled={!!o}
                  onClick={() =>
                    void p(async () => {
                      (s(`삭제 중`), await deleteSharedPage(e.id), await onDeleted(e.id), d(null));
                    })
                  }
                >{`공유 파일과 내 작업 삭제`}</button>
                <button
                  type={`button`}
                  className={`btn`}
                  onClick={() => d(null)}
                >{`취소`}</button>
              </React.Fragment>
            ) : (
              r.canWrite &&
              (r.canEdit || e.by === r.me) && (
                <IconButton
                  label={`공유함에서 삭제`}
                  onClick={() =>
                    d({
                      kind: `delete`,
                      id: e.id,
                    })
                  }
                >
                  <Trash size={15} />
                </IconButton>
              )
            )}
            {u?.id === e.id && u.mine && (
              <div className={`ask`}>
                <p>{`아직 공유함에 저장하지 않은 내 수정본이 있고, 그사이 팀원이 새로 저장했습니다.`}</p>
                <button
                  type={`button`}
                  className={`btn primary`}
                  disabled={!!o}
                  onClick={() => void p(() => m(e))}
                >{`최신 내용 열기`}</button>
                <button
                  type={`button`}
                  className={`btn`}
                  onClick={() => onOpen(u.mine)}
                >{`내 수정본 열기`}</button>
                <p
                  className={`hint`}
                >{`최신 내용을 열어도 내 수정본은 '내 작업'에 그대로 남습니다.`}</p>
              </div>
            )}
            {u?.id === e.id && u.kind === `locked` && (
              <div className={`ask`}>
                <p>{`${lv(e) ? (lv(e).by === r.me ? `다른 창에서` : f(lv(e).by) + `님이`) : `팀원이`} 이 페이지를 편집하고 있습니다. 편집이 끝날 때까지 다른 사람은 고칠 수 없습니다.`}</p>
                <button
                  type={`button`}
                  className={`btn primary`}
                  disabled={!!o}
                  onClick={() =>
                    void p(async () => {
                      let t = await openSharedPage(e.id, s);
                      onOpen(
                        {
                          ...t,
                          team: void 0,
                          id: newId(),
                          name: (t.name || `이름 없음`) + ` 사본`,
                          updatedAt: Date.now(),
                        },
                        true,
                      );
                    })
                  }
                >{`복사본으로 열기`}</button>
                <button
                  type={`button`}
                  className={`btn`}
                  disabled={!!o}
                  onClick={() => {
                    (d(null), h(e));
                  }}
                >{`보기만 하기`}</button>
                <button
                  type={`button`}
                  className={`btn`}
                  onClick={() => d(null)}
                >{`취소`}</button>
                <p
                  className={`hint`}
                >{`복사본은 '내 작업'에 새 페이지로 생기고, 공유함의 원본은 바뀌지 않습니다.`}</p>
              </div>
            )}
          </li>
        ))}
      </ul>
      {!i.length && (
        <p className={`hint`}>
          {a === `ready`
            ? `아직 공유한 페이지가 없습니다. 편집 화면 위쪽의 ‘팀에 공유’를 누르면 여기에 나옵니다.`
            : a === `loading`
              ? `공유함을 불러오는 중입니다.`
              : ``}
        </p>
      )}
      {(a === `slow` || a === `lost`) && (
        <p className={`error`} role={`alert`}>
          {`팀 공유함에 연결하지 못했습니다. `}
          {i.length
            ? `목록이 최신이 아닐 수 있습니다.`
            : `인터넷 연결을 확인하고 새로고침해 주세요.`}
        </p>
      )}
      {o && (
        <p className={`hint`} role={`status`}>
          {o}
        </p>
      )}
      {c && (
        <p className={`error`} role={`alert`}>
          {c}
        </p>
      )}
    </React.Fragment>
  );
}
function ShareDialog({ shared, project, onSaved, onClose }) {
  let [i, a] = React.useState(``),
    [o, s] = React.useState(``),
    [c, l] = React.useState(false),
    [u, d] = React.useState(null),
    f = useNames(u?.now ? [u.now.editedBy] : []),
    p = async (r) => {
      (s(``), a(`공유함에 저장 중`));
      try {
        let i = await publishProject(project, shared.team.me, r, a);
        i.ok
          ? (onSaved(i.team), d(null), l(true))
          : d({
              now: i.now,
            });
      } catch (e) {
        s(e.message);
      }
      a(``);
    },
    m = !project.team;
  return (
    <React.Fragment>
      {c ? (
        <p role={`status`}>
          {`공유함에 저장했습니다. 팀원은 `}
          <b>{`내 상세페이지 → 팀 공유함`}</b>
          {`에서 열 수 있습니다.`}
        </p>
      ) : u ? (
        <p role={`alert`}>
          {u.now
            ? `${f(u.now.editedBy)} 님이 ${ba(u.now.updatedAt)}에 먼저 저장했습니다. 덮어쓰면 그 내용은 사라집니다.`
            : `이 페이지는 공유함에서 삭제되었습니다. 다시 공유하면 새 페이지로 올라갑니다.`}
        </p>
      ) : m ? (
        <p>
          {`‘`}
          {project.name || `이름 없음`}
          {`’ 페이지를 팀 공유함에 올립니다. 이 편집기를 볼 수 있는 `}
          <b>{`조직 구성원 모두`}</b>
          {`가 내용과 사진을 볼 수 있습니다.`}
        </p>
      ) : (
        <p>
          {`‘`}
          {project.name || `이름 없음`}
          {`’ 페이지의 수정한 내용을 공유함에 저장합니다. 팀원이 여는 내용이 이것으로 바뀝니다.`}
        </p>
      )}
      {i && (
        <p className={`hint`} role={`status`}>
          {i}
        </p>
      )}
      {o && (
        <p className={`error`} role={`alert`}>
          {o}
        </p>
      )}
      <div className={`dialog-actions`}>
        <button
          type={`button`}
          className={`btn`}
          disabled={!!i}
          onClick={onClose}
        >
          {c ? `닫기` : `취소`}
        </button>
        {!c && u?.now && (
          <button
            type={`button`}
            className={`btn danger`}
            disabled={!!i}
            onClick={() => void p(`force`)}
          >{`내 내용으로 덮어쓰기`}</button>
        )}
        {!c && (
          <button
            type={`button`}
            className={`btn primary`}
            disabled={!!i}
            onClick={() => void p(u ? `new` : `check`)}
          >
            {u
              ? u.now
                ? `따로 공유하기`
                : `다시 공유`
              : m
                ? `팀에 공유`
                : `공유함에 저장`}
          </button>
        )}
      </div>
    </React.Fragment>
  );
}
export {
  sessionId,
  teamDatabase,
  teamSession,
  subscribeToPages,
  hasLocalChanges,
  useNames,
  TeamLibrary,
  ShareDialog,
};
