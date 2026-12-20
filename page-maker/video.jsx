import {
  React,
  preload,
  wideSize,
  themes,
  tallSize,
  blockTypes,
  blockBackground,
  coverVariants,
  ChevronDown,
  ChevronUp,
} from "./runtime.jsx";
import { Vt, isAnimated } from "./motion.jsx";
import {
  downloadFile,
  Ai,
  Ii,
  renderForExport,
  createCanvas,
} from "./downloads.jsx";
import { IconButton } from "./fields.jsx";
var Ta = {
    tall: [1080, 1920],
    square: [1080, 1080],
    wide: [1920, 1080],
  },
  Ea = {
    slow: [5, 280],
    normal: [3.5, 420],
    fast: [2.5, 640],
  },
  Da = 30,
  Oa = 1080,
  ka = 0.5,
  Aa = (e) =>
    e
      .filter((e) => !e.hidden)
      .flatMap((e) => {
        if (e.type !== `cover`)
          return [
            {
              id: e.id,
              block: e,
              paid: false,
              label: ``,
            },
          ];
        let t = [...new Set(coverVariants(e).map((e) => e.paid))];
        return t.map((n) => ({
          id: e.id + (n ? `:paid` : ``),
          block: e,
          paid: n,
          label: t.length > 1 ? (n ? `유료` : `무료`) : ``,
        }));
      }),
  ja = (e) => e.block.type === `title` || e.block.type === `label`,
  Ma = (e) => e.block.type === `cover` || e.block.type === `promo`;
function Na(e, t) {
  let n = [];
  for (let r of e) {
    let e = n.at(-1);
    t && e && ja(e.at(-1)) && !Ma(r) ? e.push(r) : n.push([r]);
  }
  return n;
}
function Pa(e, t, n) {
  let r = Ta[n.ratio][1],
    i = (t * Oa) / 860;
  if (Ma(e[0]))
    return {
      k: Oa / 860,
      scroll: 0,
    };
  let a = i > r && i <= r * 1.15 ? r / t : Oa / 860;
  return {
    k: a,
    scroll: Math.max(0, Math.round(t * a) - r),
  };
}
function Fa(e, t, n) {
  let [r, i] = Ea[n.pace],
    { scroll: a } = Pa(e, t, n);
  return a ? Math.min(120, Math.max(r, Math.round((2 + a / i) * 2) / 2)) : r;
}
var Ia = (e, t, n) => {
    let r = n.secs[e.at(-1).id];
    return r ? Math.min(120, Math.max(1, r)) : Fa(e, t, n);
  },
  La = (e, t) =>
    e.reduce((e, t) => e + t, 0) -
    (t.turn === `cut` ? 0 : ka * Math.max(0, e.length - 1)),
  Ra = (e, t) => {
    let n = createCanvas(e, t).getContext(`2d`, {
      alpha: false,
    });
    return ((n.imageSmoothingQuality = `high`), n);
  };
function za(e, t, n) {
  let r = Math.max(t / e.width, n / e.height) * 1.1,
    i = Ra(t, n);
  i.drawImage(
    e,
    (t - e.width * r) / 2,
    (n - e.height * r) / 2,
    e.width * r,
    e.height * r,
  );
  for (let e of [4, 16, 60, 180, 60, 16, 4, 1]) {
    let r = Ra(Math.round(t / e), Math.round(n / e));
    (r.drawImage(i.canvas, 0, 0, r.canvas.width, r.canvas.height),
      (i.canvas.width = 0),
      (i = r));
  }
  return ((i.fillStyle = `#0003`), i.fillRect(0, 0, t, n), i.canvas);
}
async function Ba(e, t, n) {
  let [r, i] = Ta[n.ratio],
    a,
    o;
  if (e.block.type === `cover`) {
    let i = coverVariants(e.block)
        .map((e, t) => ({
          ...e,
          i: t,
        }))
        .filter(
          (t) => t.paid === e.paid && t.side !== `strip` && t.side !== `og`,
        ),
      o = i.find((e) => (e.side === `tall`) == (n.ratio === `tall`)) ?? i[0];
    if (
      ((a = await Ai(
        t,
        o.i,
        o.side === `tall` ? 1 : Math.min(r, 1920) / wideSize.w,
      )),
      o.side === `tall` && a.width !== tallSize.w)
    )
      throw Error(`대표이미지를 만들지 못했습니다.`);
  } else {
    let e = Math.min(r / 860, i / t.height),
      n = Math.round(860 * e),
      s = Math.round(t.height * e),
      c = createCanvas(n, s).getContext(`2d`),
      l = Math.round(90 * e),
      u = n < r,
      d = c.createLinearGradient(0, 0, u ? n : 0, u ? 0 : s),
      f = l / (u ? n : s);
    for (let [e, t] of [
      [0, `#000`],
      [f, `#0000`],
      [1 - f, `#0000`],
      [1, `#000`],
    ])
      d.addColorStop(e, t);
    let p = await Ii(t);
    ((o = (e) => {
      (c.setTransform(n / 860, 0, 0, s / t.height, 0, 0),
        p(c, e),
        c.setTransform(1, 0, 0, 1, 0, 0),
        (!u && s >= i) ||
          ((c.globalCompositeOperation = `destination-out`),
          (c.fillStyle = d),
          c.fillRect(0, 0, n, s),
          (c.globalCompositeOperation = `source-over`)));
    }),
      o(0),
      (a = c.canvas));
  }
  let s = Math.min(r / a.width, i / a.height),
    c = Math.round(a.width * s),
    l = Math.round(a.height * s),
    u = c < r || l < i ? za(a, r, i) : null;
  return {
    draw(e, t) {
      (o?.(((t * 1e3) % Vt) / Vt),
        u && e.drawImage(u, 0, 0),
        e.drawImage(a, Math.round((r - c) / 2), Math.round((i - l) / 2), c, l));
    },
    close() {
      ((a.width = 0), u && (u.width = 0));
    },
  };
}
async function Va(e, t, n, r) {
  if (Ma(e[0])) return Ba(e[0], t[0], r);
  let [i, a] = Ta[r.ratio],
    o = t.reduce((e, t) => e + t.height, 0),
    { k: s, scroll: c } = Pa(e, o, r),
    l = Math.round(860 * s),
    u = Math.round((i - l) / 2),
    d = Math.round(o * s),
    f = Math.max(0, Math.round((a - d) / 2)),
    p = [],
    m = 0;
  for (let e of t) {
    let t = Math.round(m * s);
    ((m += e.height),
      p.push({
        y: t,
        h: Math.round(m * s) - t,
        s: e,
        paint: await Ii(e, Oa / 860),
      }));
  }
  let h = Math.min(1, n * 0.2),
    g = (e) => {
      let t = Math.min(1, Math.max(0, (e - h) / (n - h * 2))),
        r = 0.1;
      return (
        (t < r
          ? (t * t) / (2 * r)
          : t > 0.9
            ? 0.9 - (1 - t) ** 2 / (2 * r)
            : t - r / 2) / 0.9
      );
    },
    _ = e.some(
      (e) =>
        e.block.type === `image` &&
        e.block.data.fit !== `inset` &&
        e.block.data.image &&
        isAnimated(e.block) === `none`,
    ),
    v = null;
  if (_ && (u || f)) {
    let e = Ra(l, Math.min(d, a));
    for (let t of p)
      (e.setTransform(s, 0, 0, t.h / t.s.height, 0, t.y), t.paint(e, 0));
    ((v = za(e.canvas, i, a)), (e.canvas.width = 0));
  }
  return {
    draw(e, t) {
      let n = ((t * 1e3) % Vt) / Vt,
        r = f - Math.round(c * g(t));
      v && e.drawImage(v, 0, 0);
      for (let t of p)
        r + t.y >= a ||
          r + t.y + t.h <= 0 ||
          (e.setTransform(s, 0, 0, t.h / t.s.height, u, r + t.y),
          t.paint(e, n));
      if ((e.setTransform(1, 0, 0, 1, 0, 0), v)) return;
      let o = e.canvas,
        m = Math.min(a, f + d);
      (u &&
        (e.drawImage(o, u + 1, 0, 1, a, 0, 0, u + 1, a),
        e.drawImage(o, u + l - 2, 0, 1, a, u + l - 1, 0, i - u - l + 1, a)),
        f && e.drawImage(o, 0, f + 1, i, 1, 0, 0, i, f + 1),
        m < a && e.drawImage(o, 0, m - 2, i, 1, 0, m - 1, i, a - m + 1));
    },
    close() {
      for (let e of p) e.paint.free?.();
      v && (v.width = 0);
    },
  };
}
var Ha = () =>
  new Promise((e) => {
    let t = new MessageChannel();
    ((t.port1.onmessage = () => {
      (t.port1.close(), e());
    }),
      t.port2.postMessage(0));
  });
async function Ua(e, t, n, r, i) {
  let {
      Output: a,
      Mp4OutputFormat: o,
      WebMOutputFormat: s,
      BufferTarget: c,
      CanvasSource: l,
      Quality: u,
      getFirstEncodableVideoCodec: d,
    } = await preload(
      async () => {
        let {
          Output: e,
          Mp4OutputFormat: t,
          WebMOutputFormat: n,
          BufferTarget: r,
          CanvasSource: i,
          Quality: a,
          getFirstEncodableVideoCodec: o,
        } = await import(`./src-DU3038Zn.js`);
        return {
          Output: e,
          Mp4OutputFormat: t,
          WebMOutputFormat: n,
          BufferTarget: r,
          CanvasSource: i,
          Quality: a,
          getFirstEncodableVideoCodec: o,
        };
      },
      ["./src-DU3038Zn.js", "./rolldown-runtime-9C0vUP4u.js"],
      import.meta.url,
    ),
    [f, p] = Ta[n.ratio],
    m = {
      width: f,
      height: p,
    },
    h = typeof VideoEncoder > `u` ? null : await d([`avc`, `vp9`, `vp8`], m);
  if (!h)
    throw Error(
      `이 브라우저에서는 동영상을 만들 수 없습니다. 최신 크롬이나 엣지에서 열어 주세요.`,
    );
  let g = Na(t, n.join),
    _ = new Set(g.map((e) => e[0].block.id)),
    v = [...new Map(t.map((e) => [e.block.id, e.block])).values()].map((e) =>
      _.has(e.id) && e.arch
        ? {
            ...e,
            arch: 0,
          }
        : e,
    ),
    y;
  return (
    await renderForExport(e, v, async (e) => {
      let t = g.map((t) =>
          t.map((t) => e.find((e) => e.block.id === t.block.id)),
        ),
        d = g.map((e, r) =>
          Ia(
            e,
            t[r].reduce((e, t) => e + t.height, 0),
            n,
          ),
        ),
        m = La(d, n),
        _ = Math.round(m * Da),
        v = n.turn === `cut` ? 0 : ka,
        b = d.map((e, t) => d.slice(0, t).reduce((e, t) => e + t - v, 0)),
        x = Ra(f, p),
        S = Ra(f, p),
        C = Ra(f, p),
        w = new c(),
        T = h === `avc`,
        E = new a({
          format: T
            ? new o({
                fastStart: `in-memory`,
              })
            : new s(),
          target: w,
        }),
        D = new l(x.canvas, {
          codec: h,
          quality: new u({
            bitrate: f * p > 15e5 ? 9e6 : 6e6,
          }),
        });
      E.addVideoTrack(D, {
        frameRate: Da,
      });
      let O = new Map(),
        k = async (e) =>
          O.get(e) ?? (O.set(e, await Va(g[e], t[e], d[e], n)), O.get(e));
      try {
        await E.start();
        for (let e = 0, t = 0; e < _; e++) {
          r.throwIfAborted();
          let a = e / Da;
          for (; t + 1 < b.length && a >= b[t + 1] - 1e-6;) t++;
          let o = t && v ? Math.min(1, (a - b[t]) / v) : 1,
            s = await k(t);
          if (o < 1) {
            let e = o * o * (3 - 2 * o);
            ((await k(t - 1)).draw(S, a - b[t - 1]), s.draw(C, a - b[t]));
            let r = n.turn === `slide` ? Math.round(p * e) : 0;
            (x.drawImage(S.canvas, 0, -r),
              n.turn === `slide`
                ? x.drawImage(C.canvas, 0, p - r)
                : ((x.globalAlpha = e),
                  x.drawImage(C.canvas, 0, 0),
                  (x.globalAlpha = 1)));
          } else {
            for (let [e, n] of O) e < t && (n.close(), O.delete(e));
            s.draw(x, a - b[t]);
          }
          (await D.add(e / Da, 1 / Da),
            (e % 5 == 0 || e === _ - 1) &&
              (i((e + 1) / _, x.canvas), await Ha()));
        }
        (await E.finalize(),
          (y = {
            blob: new Blob([w.buffer], {
              type: T ? `video/mp4` : `video/webm`,
            }),
            ext: T ? `mp4` : `webm`,
            secs: m,
          }));
      } catch (e) {
        throw (
          E.state !== `finalized` && (await E.cancel().catch(() => {})),
          e
        );
      } finally {
        for (let e of O.values()) e.close();
        for (let e of [x, S, C]) e.canvas.width = 0;
      }
    }),
    y
  );
}
var Wa = new Map(),
  Ga = (e) => {
    let t = Math.round(e);
    return t >= 60 ? `${Math.floor(t / 60)}분 ${t % 60}초` : `${t}초`;
  },
  Ka = (e) => {
    let t = document.getElementById(`b-` + e)?.getBoundingClientRect();
    return t?.width ? (t.height / t.width) * 860 : 600;
  };
function VideoEditor({ project, summary, onBusy, onClose }) {
  let [i, a] = React.useState(
      () =>
        Wa.get(project.id) ?? {
          order: [],
          on: [],
          o: {
            ratio: `tall`,
            pace: `normal`,
            turn: `fade`,
            join: true,
            secs: {},
          },
        },
    ),
    [o, s] = React.useState({}),
    c = React.useRef(null),
    l = React.useRef(null);
  React.useEffect(() => () => l.current?.abort(), []);
  let { o: u } = i,
    d = o.busy !== void 0,
    f = Aa(project.blocks),
    p = f.map((e) => e.id),
    m = i.order.filter((e) => p.includes(e));
  p.forEach((e, t) => {
    m.includes(e) || m.splice(t ? m.indexOf(p[t - 1]) + 1 : 0, 0, e);
  });
  let h = m.map((e) => f.find((t) => t.id === e)),
    g = h.filter((e) => i.on.includes(e.id)),
    [_] = React.useState(
      () => new Map(f.map((e) => [e.block.id, Ka(e.block.id)])),
    ),
    v = (e) => e.reduce((e, t) => e + (_.get(t.block.id) ?? 600), 0),
    y = Na(g, u.join),
    b = La(
      y.map((e) => Ia(e, v(e), u)),
      u,
    ),
    x = (t) => {
      let n = {
        ...i,
        order: m,
        ...t,
      };
      (Wa.set(project.id, n), a(n), s({}));
    },
    S = (e) =>
      x({
        o: {
          ...u,
          ...e,
        },
      }),
    C = (e, t) => {
      let n = [...m];
      (n.splice(e + t, 0, ...n.splice(e, 1)),
        x({
          order: n,
        }));
    },
    w = async (t) => {
      try {
        (await downloadFile(
          t.blob,
          `${project.name.trim() || `상세페이지`}-영상.${t.ext}`,
        ),
          s({
            file: t,
            saved: true,
          }));
      } catch (e) {
        s({
          file: t,
          error: e.message,
        });
      }
    },
    T = async () => {
      let t = (l.current = new AbortController());
      (s({
        busy: 0,
      }),
        onBusy(true));
      try {
        let n = await Ua(project.blocks, g, u, t.signal, (e, t) => {
          s({
            busy: e,
          });
          let n = c.current,
            r = n?.getContext(`2d`);
          n &&
            r &&
            ((r.imageSmoothingQuality = `high`),
            r.drawImage(t, 0, 0, n.width, n.height));
        });
        await w(n);
      } catch (e) {
        s(
          t.signal.aborted
            ? {}
            : {
                error: e.message || `동영상을 만들지 못했습니다.`,
              },
        );
      } finally {
        onBusy(false);
      }
    },
    E = (e, t, n) => (
      <div className={`field`}>
        <div className={`field-head`}>
          <span>{t}</span>
        </div>
        <div className={`seg`} role={`group`} aria-label={t}>
          {n.map(([t, n]) => (
            <button
              type={`button`}
              disabled={d}
              aria-pressed={u[e] === t}
              onClick={() =>
                S({
                  [e]: t,
                })
              }
              key={t}
            >
              {n}
            </button>
          ))}
        </div>
      </div>
    ),
    [D, O] = Ta[u.ratio],
    k = 300 / Math.max(D, O);
  return (
    <React.Fragment>
      {d || o.file ? (
        <div className={`v-view`}>
          <canvas
            ref={c}
            width={D * k * 2}
            height={O * k * 2}
            style={{
              width: D * k,
              height: O * k,
            }}
            role={`img`}
            aria-label={`만드는 중인 장면`}
          />
        </div>
      ) : (
        <React.Fragment>
          <div className={`field-head`}>
            <span>
              {`나올 섹션 `}
              {g.length > 0 && `${g.length}개`}
            </span>
            <button
              type={`button`}
              className={`mini`}
              onClick={() =>
                x({
                  on: g.length === h.length ? [] : m,
                })
              }
            >
              {g.length === h.length ? `전체 해제` : `전체 선택`}
            </button>
          </div>
          <ol className={`v-list`}>
            {h.map((e, n) => {
              let r = i.on.includes(e.id),
                a = r ? y.find((t) => t.includes(e)) : null,
                o =
                  blockTypes[e.block.type].name + (e.label && ` (${e.label})`),
                s = a?.at(-1) === e;
              return (
                <li className={r ? `on` : ``} key={e.id}>
                  <label className={`row`}>
                    <input
                      type={`checkbox`}
                      checked={r}
                      onChange={() =>
                        x({
                          on: r
                            ? i.on.filter((t) => t !== e.id)
                            : [...i.on, e.id],
                        })
                      }
                    />
                    <i
                      style={{
                        background: blockBackground(e.block),
                        borderColor:
                          e.block.accent || themes[e.block.theme].accent,
                      }}
                    />
                    <span>
                      <strong>{o}</strong>
                      <small>{summary(e.block)}</small>
                    </span>
                  </label>
                  {a && !s && (
                    <small className={`v-join`}>{`다음과 함께`}</small>
                  )}
                  {a && s && (
                    <label className={`v-secs`}>
                      <input
                        type={`number`}
                        inputMode={`decimal`}
                        min={1}
                        max={120}
                        step={`0.5`}
                        aria-label={`${o} 길이(초)`}
                        value={u.secs[e.id] || ``}
                        placeholder={String(Fa(a, v(a), u))}
                        onChange={(t) =>
                          S({
                            secs: {
                              ...u.secs,
                              [e.id]: Math.max(0, +t.target.value || 0),
                            },
                          })
                        }
                      />
                      {`초`}
                    </label>
                  )}
                  <IconButton
                    label={`${o} 앞으로`}
                    disabled={!n}
                    onClick={() => C(n, -1)}
                  >
                    <ChevronUp size={16} />
                  </IconButton>
                  <IconButton
                    label={`${o} 뒤로`}
                    disabled={n === h.length - 1}
                    onClick={() => C(n, 1)}
                  >
                    <ChevronDown size={16} />
                  </IconButton>
                </li>
              );
            })}
          </ol>
          {E(`ratio`, `화면 비율`, [
            [`tall`, `세로 9:16`],
            [`square`, `정사각 1:1`],
            [`wide`, `가로 16:9`],
          ])}
          {E(`pace`, `속도`, [
            [`slow`, `천천히`],
            [`normal`, `보통`],
            [`fast`, `빠르게`],
          ])}
          {E(`turn`, `장면 전환`, [
            [`fade`, `부드럽게`],
            [`slide`, `밀어 올리기`],
            [`cut`, `바로 바꾸기`],
          ])}
          <label className={`v-check`}>
            <input
              type={`checkbox`}
              checked={u.join}
              onChange={(e) =>
                S({
                  join: e.target.checked,
                })
              }
            />
            {`섹션 제목과 소제목은 다음 섹션과 한 장면으로 묶기`}
          </label>
        </React.Fragment>
      )}
      {d && (
        <progress max={`1`} value={o.busy} aria-label={`동영상 만드는 중`} />
      )}
      <p role={`status`} className={o.error ? `error` : `hint`}>
        {o.error ??
          (d
            ? o.busy
              ? `${Math.round(o.busy * 100)}% 완료. 끝날 때까지 이 탭을 열어 두세요.`
              : `준비 중`
            : o.file
              ? `${Ga(o.file.secs)} 영상(${(o.file.blob.size / 1048576).toFixed(1)}MB)을 저장했습니다. 다운로드 폴더를 확인하세요.`
              : g.length
                ? `${y.length}장면, 총 ${Ga(b)}. 한 화면보다 긴 섹션은 위에서 아래로 훑어 내려갑니다. 소리는 없습니다.`
                : `영상에 나올 섹션을 골라 주세요. 위에 있는 섹션부터 차례로 나옵니다.`)}
      </p>
      <div className={`dialog-actions`}>
        {d ? (
          <button
            type={`button`}
            className={`btn`}
            onClick={() => l.current?.abort()}
          >{`취소`}</button>
        ) : (
          <React.Fragment>
            <button
              type={`button`}
              className={`btn`}
              onClick={onClose}
            >{`닫기`}</button>
            {o.file && (
              <button
                type={`button`}
                className={`btn`}
                onClick={() => s({})}
              >{`설정 바꾸기`}</button>
            )}
            {o.file ? (
              <button
                type={`button`}
                className={`btn primary`}
                onClick={() => void w(o.file)}
              >{`다시 저장`}</button>
            ) : (
              <button
                type={`button`}
                className={`btn primary`}
                disabled={!g.length}
                onClick={() => void T()}
              >{`동영상 만들기`}</button>
            )}
          </React.Fragment>
        )}
      </div>
    </React.Fragment>
  );
}
export { VideoEditor };
