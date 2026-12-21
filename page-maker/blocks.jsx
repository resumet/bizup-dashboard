import { Rt, isAnimated, Promo, Decoration, MotionImage } from "./motion.jsx";
import { $t, calendarDays } from "./calendar.jsx";
import {
  React,
  loadProp,
  coverBounds,
  propTypes,
  coverColors,
  sideKey,
  renderText,
  coverProps,
  cachedProp,
  coverSizes,
  giftImage,
  propLayout,
  plainText,
  numericValue,
  radiusDefaults,
  themes,
  palette,
  highlights,
  classModes,
  modeKeys,
  blockBackground,
  coverVariants,
} from "./runtime.jsx";
import { Book } from "./books.jsx";
import { cleanBullets } from "./course-import.mjs";
function PriceRow({ item, size, accent, position }) {
  const { before, after, unit } = item;
  const stacked = Boolean(before) && position === "above";
  const layout = stacked
    ? {
        display: "grid",
        gridTemplateColumns: "auto auto",
        rowGap: 0,
        marginRight: 0,
        marginTop: 12,
      }
    : undefined;
  return (
    <div className="p-row" style={layout}>
      {before && (
        <s
          style={{
            fontSize: size * 0.43,
            ...(stacked && {
              gridColumn: "1 / -1",
              lineHeight: 1.15,
            }),
          }}
        >
          <RichText plain text={stacked ? before + (unit || "") : before} />
        </s>
      )}
      {before && !stacked && (
        <svg
          width={size * 0.61}
          height={size * 0.41}
          viewBox="0 0 92 62"
          fill="none"
          stroke={accent}
          strokeWidth="4"
          strokeLinejoin="round"
          strokeLinecap="round"
        >
          <path d="M4 8h46L22 48h62M70 35l15 13-15 11" />
        </svg>
      )}
      <strong
        style={{
          fontSize: size,
        }}
      >
        <RichText plain text={after} />
      </strong>
      <span
        className="p-unit"
        style={{
          fontSize: Math.max(20, size * 0.28),
          paddingBottom: size * 0.187,
        }}
      >
        <RichText plain text={unit} />
      </span>
    </div>
  );
}
function RichText({ text, plain, font }) {
  return (
    <React.Fragment>
      {renderText(text ?? ``, !plain)
        .map((e) =>
          font
            ? {
                ...e,
                font: font === `basic` ? `` : font,
              }
            : e,
        )
        .map((e, t) =>
          e.hl || e.font ? (
            <u className={(e.hl ? `hl ` : ``) + e.font} key={t}>
              {e.text}
            </u>
          ) : (
            e.text
          ),
        )}
    </React.Fragment>
  );
}
function Gift({ kind, color, ink, side = `wide`, style }) {
  let [o, s] = React.useState(cachedProp(kind, color, ink, side));
  return (
    React.useEffect(() => {
      let a = false,
        o = setTimeout(
          () =>
            void loadProp(kind, color, ink, side).then((e) => {
              a || s(e);
            }),
          cachedProp(kind, color, ink, side) ? 0 : 60,
        );
      return () => {
        ((a = true), clearTimeout(o));
      };
    }, [kind, color, ink, side]),
    o ? <img src={o} alt={``} data-kind={kind} style={style} /> : null
  );
}
var tn = (e, t) =>
    Math.max(
      1,
      ...e
        .split(
          `
`,
        )
        .map((e) =>
          [...(t ? plainText(e) : e.replace(/[{}]/g, ``))].reduce(
            (e, t) =>
              e +
              (t === ` `
                ? 0.22
                : t === `I` || /[.,:;!'|()il]/.test(t)
                  ? 0.3
                  : t.charCodeAt(0) > 11904
                    ? 0.88
                    : 0.64),
            0,
          ),
        ),
    ),
  nn = 184;
function Cover({ block, side, paid }) {
  let r = coverColors(block),
    { w: a, h: c, shown: u } = coverSizes[side],
    d = side === `tall`,
    f = side === `strip`,
    [m, h] = coverBounds[side],
    _ = (t) => (block.data[t] ?? ``).trim(),
    v = (n, r, i, a) =>
      numericValue(
        block.data[sideKey(n, side)],
        d
          ? i
          : f
            ? a
            : side === `og`
              ? ({
                  titleSize: 112,
                  chipSize: 54,
                  photoSize: 94,
                  photoX: 79,
                  nameSize: 48,
                }[n] ?? r)
              : r,
      ),
    y = (e, t, n = false, r = 940) => (d || f ? Math.min(e, r / tn(t, n)) : e),
    b = _(`namePos`) === `left`,
    x = (v(`photoSize`, 90, 53, 92) / 100) * c,
    S = m + (v(`photoX`, 82, 50, 69) / 100) * h,
    C = block.radius ?? 50,
    T = _(paid ? `premium` : `label`),
    E = paid ? `` : _(`time`),
    D = paid ? `` : _(`live`),
    k = f
      ? Math.max(
          120,
          S - x * (b && (_(`name`) || _(`nick`)) ? 0.85 : 0.42) - nn,
        )
      : 940,
    A = _(`title`),
    ee = y(v(`titleSize`, 128, 180, 34), A, true, k);
  if (f) {
    let e = A.replace(/\s*\n\s*/g, ` `),
      t = y(v(`titleSize`, 128, 180, 34), e, true, k),
      n = Math.min(
        ee,
        60 /
          (A.split(`
`).length *
            1.13),
      );
    n > t * 1.1 ? (ee = n) : ((A = e), (ee = t));
  }
  return (
    <div
      className={`p-cover-frame`}
      style={{
        width: u,
        height: Math.round((u * c) / a),
        background: r.bottom,
      }}
    >
      <div
        className={
          `p-cover` +
          (r.dark ? `` : ` light`) +
          (side === `wide` ? `` : ` ` + side)
        }
        data-cover={true}
        style={{
          "--hl": r.label,
          "--accent": r.accent,
          width: a,
          height: c,
          color: r.ink,
          transform: `scale(${u / a})`,
          background: f
            ? `linear-gradient(90deg, ${r.bottom} 2%, ${r.top} 33%, ${r.top} 67%, ${r.bottom} 98%)`
            : `linear-gradient(${r.top}, ${r.bottom} 92%)`,
        }}
      >
        <div
          className={`p-cover-props`}
          style={{
            opacity: numericValue(block.data.propsOpacity, 80) / 100,
          }}
        >
          {coverProps(block).map((e) => {
            let [n, i, s] = propLayout(e, side),
              l = (s / 100) * h;
            return (
              <Gift
                kind={e.kind}
                color={r.prop}
                ink={r.ink}
                side={side}
                style={
                  propTypes[e.kind].flat
                    ? {
                        left: 0,
                        top: 0,
                        width: a,
                        height: c,
                      }
                    : {
                        left: m + (n / 100) * h - l / 2,
                        top: (i / 100) * c - l / 2,
                        width: l,
                        height: l,
                      }
                }
                key={e.kind}
              />
            );
          })}
        </div>
        <i
          className={`p-cover-shade`}
          style={{
            background: `linear-gradient(${r.bottom}00 ${d ? 50 : 35}%, ${r.bottom}${f ? `80` : r.dark ? `d9` : `99`})`,
          }}
        />
        {_(`photo`) ? (
          <img
            className={`p-cover-photo`}
            src={_(`photo`)}
            alt={``}
            style={{
              height: x,
              left: S,
              bottom: (v(`photoY`, 0, 0, 0) / 100) * c,
            }}
          />
        ) : (
          <svg
            className={`p-cover-photo`}
            viewBox={`0 0 400 460`}
            width={(x * 0.92 * 400) / 460}
            height={x * 0.92}
            style={{
              left: S,
              bottom: (v(`photoY`, 0, 0, 0) / 100) * c,
            }}
            aria-hidden={true}
          >
            <path
              d={`M200 30c58 0 92 42 92 100 0 44-16 82-42 104v34c70 18 138 50 150 192H0c12-142 80-174 150-192v-34c-26-22-42-60-42-104 0-58 34-100 92-100z`}
              fill={r.ink}
              opacity={`.16`}
            />
          </svg>
        )}
        {r.dark && !f && (
          <i
            className={`p-cover-foot`}
            style={{
              background: `linear-gradient(${r.bottom}00, ${r.bottom}cc)`,
            }}
          />
        )}
        <div
          className={`p-cover-text`}
          style={
            f
              ? {
                  left: nn,
                }
              : void 0
          }
        >
          {(T || E || D) && (
            <div
              className={`p-cover-head`}
              style={
                d
                  ? {
                      fontSize: y(
                        paid ? 64 : 56,
                        tn(T + D, false) + (D ? 2.4 : 0) > tn(E, false)
                          ? T + D
                          : E,
                        false,
                        D ? 700 : 800,
                      ),
                    }
                  : f
                    ? {
                        fontSize: Math.min(
                          numericValue(block.data.bHeadSize, 22),
                          Math.max(k, S - nn - x * 0.1) /
                            (tn(T + E + D, false) +
                              (T && E ? 1.4 : 0.2) +
                              (D ? 2.4 : 0)),
                        ),
                      }
                    : void 0
              }
            >
              {T && (
                <b>
                  <RichText plain={true} text={T} />
                </b>
              )}
              {T && (d ? D : E) && <i />}
              {E && (
                <span>
                  <RichText plain={true} text={E} />
                </span>
              )}
              {D && (
                <em>
                  <svg
                    width={`20`}
                    height={`20`}
                    viewBox={`0 0 20 20`}
                    aria-hidden={true}
                  >
                    <circle
                      cx={`10`}
                      cy={`10`}
                      r={`8`}
                      fill={`none`}
                      stroke={`#fff`}
                      strokeWidth={`3`}
                    />
                    <path d={`M8 6.2v7.6l5.6-3.8z`} fill={`#fff`} />
                  </svg>
                  <RichText plain={true} text={D} />
                </em>
              )}
            </div>
          )}
          {_(`chip`) && (
            <div
              className={`p-cover-chip`}
              style={{
                borderRadius: C >= 50 ? 999 : C * 1.3,
                fontSize: y(
                  v(`chipSize`, 60, 84, 16),
                  _(`chip`),
                  false,
                  f ? k - 24 : 860,
                ),
              }}
            >
              <RichText plain={true} text={_(`chip`)} />
            </div>
          )}
          {A && (
            <h1
              style={{
                fontSize: ee,
              }}
            >
              <RichText text={A} />
            </h1>
          )}
        </div>
        {(_(`name`) || _(`nick`)) && (
          <div
            className={
              `p-cover-name` + (!r.dark && (b || !_(`photo`)) ? ` plain` : ``)
            }
            style={{
              ...(f
                ? b
                  ? {
                      right: a - S + x * 0.36,
                    }
                  : {
                      left: S + x * 0.17,
                    }
                : b
                  ? d
                    ? {
                        left: 64,
                        right: `auto`,
                      }
                    : {
                        right: a - S + x * 0.36,
                      }
                  : {}),
              justifyItems:
                {
                  left: `start`,
                  right: `end`,
                }[_(`nameAlign`)] ?? `center`,
            }}
          >
            {_(`stars`) !== `off` && <small>{`★★★★★`}</small>}
            {_(`nick`) && (
              <span>
                <RichText plain={true} text={_(`nick`)} />
              </span>
            )}
            {_(`name`) && (
              <strong
                style={{
                  fontSize: v(`nameSize`, 52, 88, 17),
                }}
              >
                <RichText plain={true} text={_(`name`)} />
              </strong>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
function CoverPreview({ block }) {
  return (
    <section className={`p-block p-t-cover`}>
      {coverVariants(block).map((t) => (
        <Cover block={block} {...t} key={t.name} />
      ))}
    </section>
  );
}
function Heading({ text, color, secondColor, font, size, spacing }) {
  const ref = React.useRef(null);
  const [split, setSplit] = React.useState(-1);
  const runs = renderText(text || "", true);
  const plain = runs.map(run => run.text).join("");
  React.useLayoutEffect(() => {
    const heading = ref.current.parentElement;
    const ctx = document.createElement("canvas").getContext("2d");
    function measure() {
      if (!ctx || plain.includes("\n") || !heading.clientWidth) return setSplit(-1);
      const style = getComputedStyle(heading);
      ctx.font = style.fontWeight + " " + style.fontSize + " " + style.fontFamily;
      const width = str => ctx.measureText(str).width + (parseFloat(style.letterSpacing) || 0)*str.length;
      if (width(plain) < heading.clientWidth * 0.94) return setSplit(-1);
      let best = Infinity, at = -1;
      for (const match of plain.matchAll(/\s+/gu)) {
        const left = plain.slice(0, match.index).trim(), right = plain.slice(match.index).trim();
        if (!left || !right) continue;
        const delta = Math.abs(width(left)-width(right));
        if (delta < best) { best = delta; at = match.index; }
      }
      setSplit(at);
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(heading);
    document.fonts.addEventListener("loadingdone", measure);
    return () => { observer.disconnect(); document.fonts.removeEventListener("loadingdone", measure); };
  }, [plain, font, size, spacing]);
  // Split the visible characters, keeping inline font and emphasis runs intact.
  const lines = [[]];
  let offset = 0;
  for (const run of runs) {
    let value = run.text;
    const index = split - offset;
    if (!plain.includes("\n") && index >= 0 && /\s/.test(value[index] || "")) {
      value = value.slice(0,index) + "\n" + value.slice(index+1).trimStart();
    }
    offset += run.text.length;
    value.split("\n").forEach((part,i)=>{
      if (i) lines.push([]);
      const line = lines.at(-1);
      const face = font === "basic" ? "" : font || run.font;
      line.push(run.hl || face ? <u key={line.length} className={(run.hl ? "hl " : "") + face}>{part}</u> : part);
    });
  }
  return <span ref={ref}>{lines.map((line,i)=>{
    const ink = [color,secondColor][i];
    return <React.Fragment key={i}>{i>0 && <br/>}
      {ink ? <mark style={{backgroundImage:"linear-gradient("+ink+", "+ink+")"}}>{line}</mark> : line}
    </React.Fragment>;
  })}</span>;
}
var sn = (e) =>
    e
      .split(
        `
`,
      )
      .map((e) => e.trim())
      .filter(Boolean),
  cn = {
    license: "M3 4h18v5a3 3 0 0 0 0 6v5H3v-5a3 3 0 0 0 0-6zM15 4v3m0 3v4m0 3v3M7 12l2 2 3-4",
    pdf: `M6 2.5h8l5 5v14H6zM14 2.5v5h5M9.5 13h6M9.5 17h6`,
    vod: `M2.5 4.5h19v15h-19zM10 8.8v6.4l5-3.2z`,
  },
  ln = Array.from(
    {
      length: 44,
    },
    (e, t) => {
      let n = (t / 44) * Math.PI * 2 + (t % 3) * 0.05,
        r = 330 + ((t * 97) % 140),
        i = 0.012 + ((t * 31) % 5) * 0.004,
        a = (e, t) =>
          `${(430 + e * Math.cos(t)).toFixed(1)} ${(340 + e * Math.sin(t)).toFixed(1)}`;
      return `M${a(r, n)}L${a(1e3, n - i)}L${a(1e3, n + i)}Z`;
    },
  ).join(``),
  un = [`일`, `월`, `화`, `수`, `목`, `금`, `토`],
  dn = {
    live: `M12 13.2a1.2 1.2 0 1 0 0-2.4 1.2 1.2 0 0 0 0 2.4zM8 8a5.6 5.6 0 0 0 0 8M16 8a5.6 5.6 0 0 1 0 8M5 5a9.9 9.9 0 0 0 0 14M19 5a9.9 9.9 0 0 1 0 14`,
    offline: `M12 21.5c4.6-4.7 7-8.3 7-11.3a7 7 0 1 0-14 0c0 3 2.4 6.6 7 11.3zM12 12.4a2.4 2.4 0 1 0 0-4.8 2.4 2.4 0 0 0 0 4.8z`,
    vod: cn.vod,
    consult: "M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 7 0 0 1 16 0",
    group: "M13 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M2 21a7 7 0 0 1 14 0M16 4a4 4 0 0 1 0 8M17 14q5 1 5 7",
  },
  fn = (e) => (e === 0 ? `sun` : e === 6 ? `sat` : ``);
function Benefit({ m: e, colors }) {
  let n = new Date(e.year, e.month - 1, 1).getDay(),
    r = new Date(e.year, e.month, 0).getDate(),
    i = calendarDays(e.year, e.month);
  return (
    <div className={`p-card p-cal`}>
      <h4>
        {e.year}
        {`년 `}
        {e.month}
        {`월`}
      </h4>
      <div className={`p-grid`}>
        {un.map((e, t) => (
          <b className={fn(t)} key={e}>
            {e}
          </b>
        ))}
        {Array.from(
          {
            length: n,
          },
          (e, t) => (
            <span key={`e` + t} />
          ),
        )}
        {Array.from(
          {
            length: r,
          },
          (r, i) => (
            <span key={i}>
              <i
                className={
                  (e.marks[i + 1] ? `on` : fn((n + i) % 7)) +
                  ($t(e.year, e.month, i + 1) ? ` holiday` : ``)
                }
                style={{
                  background: colors[e.marks[i + 1] - 1],
                }}
              >
                {i + 1}
              </i>
            </span>
          ),
        )}
      </div>
      {i.length > 0 && (
        <p className={`p-holidays`}>
          {i.map((e) => (
            <span key={e}>
              {`· `}
              {e}
            </span>
          ))}
        </p>
      )}
    </div>
  );
}
function BlockContent({ block: block, accent: accent, live, palette: r }) {
  let fieldValue = (t) => block.data[t] ?? ``,
    a = block.data.items ?? [],
    o = r?.split(`,`) ?? palette(block.theme, accent),
    s = fieldValue(`image`),
    c = (e, t) => ({
      fontSize: t,
      ...(fieldValue(e) && {
        letterSpacing: fieldValue(e) + `px`,
        "--font-ls": fieldValue(e) + `px`,
      }),
    }),
    l = (e) => (e.startsWith(`builtin:`) ? giftImage(e.slice(8), accent) : e),
    u = l(s);
  switch (block.type) {
    case `promo`:
      return <Promo block={block} live={live} />;
    case `hero`:
      return (
        <div className={`p-center`}>
          {u && (
            <MotionImage
              className={`p-art`}
              src={u}
              motion={isAnimated(block)}
              live={live}
            />
          )}
          <div className={`p-lines`}>
            {sn(fieldValue(`lines`)).map((e, t) => (
              <h1 key={t}>
                <RichText text={e} />
              </h1>
            ))}
          </div>
          {fieldValue(`pill`) && (
            <div className={`p-pill`}>
              <RichText plain={true} text={fieldValue(`pill`)} />
            </div>
          )}
          {fieldValue(`note`) && (
            <p className={`p-note`}>
              <RichText plain={true} text={fieldValue(`note`)} />
            </p>
          )}
        </div>
      );
    case `price`: {
      let P = numericValue(fieldValue(`priceSize`), 142),
        W = Math.max(1, parseInt(fieldValue(`months`)) || 12),
        F = (e) => {
          let t = parseFloat(String(e ?? ``).replace(/[^\d.]/g, ``));
          return Number.isFinite(t) ? t : NaN;
        },
        K = (e) =>
          e.toLocaleString(`ko-KR`, {
            maximumFractionDigits: 1,
          });
      return (
        <div className={`p-stack`}>
          {a.map((e, n) => {
            let r = F(e.before),
              o = F(e.after),
              discount = r - o,
              c = fieldValue(`discountBadge`) !== `off` && discount > 0,
              u = e.monthly
                ? e.monthly
                : o > 0
                  ? K(
                      o >= 1e4
                        ? Math.round(o / W)
                        : Math.round((o / W) * 10) / 10,
                    ) + (e.unit || ``)
                  : ``;
            return (
              <div className={`p-card p-price` + (c ? ` has-off` : ``)} key={n}>
                {c && (
                  <div className={`p-off`}>
                    <b>
                      <RichText
                        plain={true}
                        text={K(discount) + (e.unit || ``)}
                      />
                    </b>
                    <span>{fieldValue(`offWord`) || `할인`}</span>
                  </div>
                )}
                {e.label && (
                  <span
                    className={`p-tag`}
                    style={{
                      fontSize: numericValue(fieldValue(`labelSize`), 26),
                    }}
                  >
                    <RichText plain={true} text={e.label} />
                  </span>
                )}
                <PriceRow
                  item={e}
                  size={P}
                  accent={accent}
                  position={fieldValue("pricePosition")}
                />
                {fieldValue(`installment`) !== `off` && u && (
                  <div className={`p-pay`}>
                    <span className={`p-pay-tag`}>
                      <svg
                        viewBox={`0 0 24 18`}
                        width={`1.25em`}
                        height={`.95em`}
                      >
                        <rect
                          x={`.5`}
                          y={`.5`}
                          width={`23`}
                          height={`17`}
                          rx={`3`}
                          fill={`#fff`}
                        />
                        <path
                          d={`M.5 4.5h23v3.5H.5z`}
                          style={{
                            fill: `var(--accent)`,
                          }}
                        />
                        <path
                          d={`M3.5 12.5h7`}
                          style={{
                            stroke: `var(--accent)`,
                          }}
                          strokeWidth={`1.6`}
                          strokeLinecap={`round`}
                        />
                      </svg>
                      {`${W}개월 무이자 가능`}
                    </span>
                    <i />
                    <span className={`p-pay-month`}>
                      {`월 `}
                      <b>
                        <RichText plain={true} text={u} />
                      </b>
                      {` x ${W}개월`}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      );
    }
    case `title`:
      return (
        <div className={`p-center`}>
          {fieldValue(`eyebrow`) && (
            <p className={`p-eyebrow`}>
              <RichText plain={true} text={fieldValue(`eyebrow`)} />
            </p>
          )}
          {u && (
            <MotionImage
              className={`p-art`}
              src={u}
              motion={isAnimated(block)}
              live={live}
            />
          )}
          {fieldValue(`badge`) && (
            <div className={`p-badge`}>
              <RichText plain={true} text={fieldValue(`badge`)} />
            </div>
          )}
          {fieldValue(`small`) && (
            <p className={`p-small`}>
              <RichText plain={true} text={fieldValue(`small`)} />
            </p>
          )}
          {fieldValue(`title`) && (
            <h2 style={{marginTop: fieldValue("small")?.trim() ? numericValue(fieldValue("titleGap"), 0) : 0}}>
              <RichText text={fieldValue(`title`)} />
            </h2>
          )}
          {fieldValue(`desc`) && (
            <p className={`p-desc`}>
              <RichText text={fieldValue(`desc`)} />
            </p>
          )}
        </div>
      );
    case `label`:
      return (
        <div className={`p-center`}>
          {fieldValue(`text`) && (
            <div
              className={
                `p-label ` + (fieldValue(`style`) === `white` ? `white` : ``)
              }
            >
              <RichText plain={true} text={fieldValue(`text`)} />
            </div>
          )}
          {fieldValue(`desc`) && (
            <p className={`p-labeldesc`}>
              <RichText text={fieldValue(`desc`)} />
            </p>
          )}
        </div>
      );
    case `benefits`: {
      let e = parseInt(fieldValue(`start`)),
        t = numericValue(fieldValue(`top`), 44),
        n = numericValue(fieldValue(`left`), 40),
        r = {
          paddingTop: t,
          paddingBottom:
            fieldValue(`linkY`) === `off`
              ? numericValue(fieldValue(`bottom`), 34)
              : t,
          paddingLeft: n,
          paddingRight:
            fieldValue(`linkX`) === `off`
              ? numericValue(fieldValue(`right`), 40)
              : n,
        },
        o = numericValue(fieldValue(`imageSize`), 200),
        s = Number.isNaN(e) ? 1 : e;
      return (
        <div
          className={`p-stack`}
          style={{
            gap: numericValue(fieldValue(`gap`), 34),
          }}
        >
          {a.map((e, t) => {
            let n = e.format === `pdf` && !!e.mockup,
              a = n ? `` : l(e.image ?? ``);
            return (
              <div
                className={
                  `p-card p-benefit ` +
                  fieldValue(`shadow`) +
                  ((a || n) && fieldValue(`imagePos`)
                    ? ` p-side-` + fieldValue(`imagePos`)
                    : ``)
                }
                style={r}
                key={t}
              >
                {n && (
                  <Book
                    font={e.mockupFont}
                    kind={e.mockup}
                    title={e.title}
                    no={plainText(`${fieldValue(`tag`)} ${s + t}`)}
                    brand={fieldValue(`mockupBrand`)}
                    height={
                      numericValue(fieldValue(`mockupSize`), 440) *
                      (e.mockup === `square` && fieldValue(`imagePos`)
                        ? 0.72
                        : 1)
                    }
                  />
                )}
                {a && (
                  <img
                    className={`p-pic`}
                    src={a}
                    alt={``}
                    style={
                      fieldValue(`imagePos`)
                        ? {
                            width: o,
                          }
                        : {
                            maxHeight: o,
                          }
                    }
                  />
                )}
                <div className={`p-text`}>
                  <span className={`p-corner`} style={c(`tagSpacing`)}>
                    <RichText
                      plain={true}
                      font={fieldValue(`tagFont`)}
                      text={`${fieldValue(`tag`)} ${s + t}`}
                    />
                  </span>
                  <h3
                    style={c(
                      `titleSpacing`,
                      numericValue(fieldValue(`titleSize`), 37),
                    )}
                  >
                    <Heading
                      font={fieldValue(`titleFont`)}
                      text={e.title}
                      color={highlights[e.mark]}
                      secondColor={highlights[e.mark2]}
                      size={fieldValue("titleSize")}
                      spacing={fieldValue("titleSpacing")}
                    />
                  </h3>
                  {(e.value || cn[e.format]) && (
                    <p
                      style={c(
                        `valueSpacing`,
                        numericValue(fieldValue(`valueSize`), 25),
                      )}
                    >
                      {cn[e.format] && (
                        <span className={`p-chip ` + e.format} style={{borderRadius:numericValue(fieldValue("chipRadius"),50)}}>
                          <svg
                            width={`24`}
                            height={`24`}
                            viewBox={`0 0 24 24`}
                            fill={`none`}
                            stroke={`currentColor`}
                            strokeWidth={`2.2`}
                            strokeLinejoin={`round`}
                            strokeLinecap={`round`}
                          >
                            <path d={cn[e.format]} />
                          </svg>
                          {e.format === "license" ? "프로그램 이용권" : e.format.toUpperCase()}
                        </span>
                      )}
                      {e.value && (
                        <span>
                          <RichText
                            plain={true}
                            font={fieldValue(`valueFont`)}
                            text={e.value}
                          />
                        </span>
                      )}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      );
    }
    case `curriculum`:
      return (
        <div className={`p-stack wide`}>
          {a.map((e, n) => (
            <div
              className={`p-card p-lesson`}
              style={{
                "--accent": o[modeKeys.indexOf(e.mode)] ?? accent,
              }}
              key={n}
            >
              <header>
                {(e.week || e.date || e.mode) && (
                  <div>
                    {e.week && (
                      <b>
                        <RichText plain={true} text={e.week} />
                      </b>
                    )}
                    {e.date && (
                      <span>
                        <RichText plain={true} text={e.date} />
                      </span>
                    )}
                    {e.mode && (
                      <small>
                        <svg
                          width={`24`}
                          height={`24`}
                          viewBox={`0 0 24 24`}
                          fill={`none`}
                          stroke={`currentColor`}
                          strokeWidth={`2.3`}
                          strokeLinejoin={`round`}
                          strokeLinecap={`round`}
                        >
                          <path d={dn[e.mode]} />
                        </svg>
                        {classModes.find(([t]) => t === e.mode)?.[1]}
                      </small>
                    )}
                  </div>
                )}
                <h3
                  style={c(
                    `titleSpacing`,
                    numericValue(fieldValue(`titleSize`), 38),
                  )}
                >
                  <RichText
                    plain={true}
                    font={fieldValue(`titleFont`)}
                    text={e.title}
                  />
                </h3>
              </header>
              {(e.bullets || e.note) && (
                <div
                  className={`p-lessonbody`}
                  style={c(
                    `bodySpacing`,
                    numericValue(fieldValue(`bodySize`), 26),
                  )}
                >
                  <ul>
                    {sn(cleanBullets(e.bullets)).map((e, t) => (
                      <li key={t}>
                        <RichText font={fieldValue(`bodyFont`)} text={e} />
                      </li>
                    ))}
                  </ul>
                  {e.note && (
                    <p>
                      <RichText
                        plain={true}
                        font={fieldValue(`bodyFont`)}
                        text={e.note}
                      />
                    </p>
                  )}
                </div>
              )}
              {e.mode === `offline` && fieldValue(`offlineNote`).trim() && (
                <p className={`p-offline`}>
                  <RichText text={fieldValue(`offlineNote`).trim()} />
                </p>
              )}
            </div>
          ))}
        </div>
      );
    case `guide`:
      return (
        <div className={`p-center`}>
          <p
            className={`p-guide`}
            style={{
              fontSize: numericValue(fieldValue(`size`), 42),
            }}
          >
            <RichText text={fieldValue(`text`)} />
          </p>
        </div>
      );
    case `calendar`:
      return (
        <React.Fragment>
          <div className={`p-stack`}>
            {(block.data.months ?? []).map((e, t) => (
              <Benefit m={e} colors={o} key={t} />
            ))}
          </div>
          {o.some((e, t) => fieldValue(`legend` + (t + 1))) && (
            <div className={`p-legend`}>
              {o.map(
                (e, t) =>
                  fieldValue(`legend` + (t + 1)) && (
                    <p key={t}>
                      <i
                        style={{
                          background: e,
                        }}
                      />
                      <span>
                        <RichText
                          plain={true}
                          text={fieldValue(`legend` + (t + 1))}
                        />
                      </span>
                    </p>
                  ),
              )}
            </div>
          )}
        </React.Fragment>
      );
    case `notice`:
      return (
        <div className={`p-card p-notice`}>
          {fieldValue(`title`) && (
            <h4>
              <RichText plain={true} text={fieldValue(`title`)} />
            </h4>
          )}
          <ul>
            {a
              .filter((e) => e.text?.trim())
              .map((e, t) => (
                <li key={t}>
                  <RichText text={e.text} />
                </li>
              ))}
          </ul>
        </div>
      );
    case `text`:
      return (
        <div className={`p-center`}>
          {fieldValue(`title`) && (
            <h2 className={`mid`}>
              <RichText text={fieldValue(`title`)} />
            </h2>
          )}
          {fieldValue(`body`) && (
            <p className={`p-body`}>
              <RichText text={fieldValue(`body`)} />
            </p>
          )}
        </div>
      );
    case `gifts`: {
      let s = parseInt(fieldValue(`start`)),
        o = Number.isNaN(s) ? 1 : s,
        c = block.accent || `#ee3a2c`,
        u = {
          gray: [`#1b1c20`, `#fff`, `#a9a9ad`],
          white: [`#ffffff`, `#141414`, `#666`],
        }[fieldValue(`bg`)] ?? [`#000`, `#fff`, `#a9a9ad`],
        d = block.radius ?? 40,
        f = numericValue(fieldValue(`imageSize`), 310);
      return (
        <div
          className={`p-gifts`}
          style={{
            color: `var(--ink)`,
            "--ga": c,
            "--gr": d + `px`,
          }}
        >
          <div className={`pg-head`}>
            {fieldValue(`pill`) && (
              <span className={`pg-pill`}>
                <RichText plain={true} text={fieldValue(`pill`)} />
              </span>
            )}
            {fieldValue(`heading`) && (
              <h3>
                <RichText text={fieldValue(`heading`)} />
              </h3>
            )}
            {fieldValue(`big`) && (
              <h2>
                <RichText text={fieldValue(`big`)} />
              </h2>
            )}
            {fieldValue(`sub`) && (
              <p
                style={{
                  color: `var(--sub)`,
                }}
              >
                <RichText plain={true} text={fieldValue(`sub`)} />
              </p>
            )}
          </div>
          <div className={`pg-list`}>
            {a.map((e, t) => {
              let n = ((e) =>
                e.startsWith(`builtin:`) ? giftImage(e.slice(8), c) : e)(
                e.image ?? ``,
              );
              return (
                <div className={`pg-card`} key={t}>
                  <div className={`pg-text`}>
                    <div className={`pg-tags`}>
                      <span className={`pg-no`}>
                        <RichText
                          plain={true}
                          text={`${fieldValue(`tag`)} ${o + t}`}
                        />
                      </span>
                      {e.format && (
                        <span className={`pg-fmt`}>
                          <RichText plain={true} text={e.format} />
                        </span>
                      )}
                    </div>
                    {e.quote && (
                      <p className={`pg-quote`}>
                        <RichText plain={true} text={`“${e.quote}”`} />
                      </p>
                    )}
                    {e.title && (
                      <h4
                        style={{
                          fontSize: numericValue(fieldValue(`titleSize`), 36),
                        }}
                      >
                        <RichText text={e.title} />
                      </h4>
                    )}
                    {fieldValue(`button`) && (
                      <span className={`pg-btn`}>
                        <RichText plain={true} text={fieldValue(`button`)} />
                      </span>
                    )}
                  </div>
                  {n && (
                    <img
                      className={`pg-pic`}
                      src={n}
                      alt={``}
                      style={{
                        width: f,
                        height: f * 1.1,
                      }}
                    />
                  )}
                </div>
              );
            })}
          </div>
          {(fieldValue(`ctaSmall`) ||
            fieldValue(`ctaBig`) ||
            fieldValue(`ctaNote`)) && (
            <div className={`pg-cta`}>
              {fieldValue(`ctaSmall`) && (
                <p>
                  <RichText plain={true} text={fieldValue(`ctaSmall`)} />
                </p>
              )}
              {fieldValue(`ctaBig`) && (
                <strong>
                  <RichText text={fieldValue(`ctaBig`)} />
                </strong>
              )}
              {fieldValue(`ctaNote`) && (
                <small>
                  <RichText plain={true} text={fieldValue(`ctaNote`)} />
                </small>
              )}
            </div>
          )}
        </div>
      );
    }
    case `premium`: {
      let s = block.accent || `#5ed3f3`,
        o =
          {
            black: `linear-gradient(#1a1a1d,#050506 40%)`,
            purple: `linear-gradient(#3a1d72,#140a2e 40%)`,
          }[fieldValue(`bg`)] ?? `linear-gradient(#173a7e,#0a1b3d 34%)`,
        c = numericValue(fieldValue(`textSize`), 52),
        u = ((e) => (e.startsWith(`builtin:`) ? giftImage(e.slice(8), s) : e))(
          fieldValue(`image`),
        ),
        d = l(fieldValue(`bottomImage`)),
        f = fieldValue(`dates`)
          .split(`\n`)
          .map((e) => e.trim())
          .filter(Boolean),
        p = fieldValue(`points`)
          .split(`\n`)
          .map((e) => e.trim())
          .filter(Boolean),
        m = fieldValue(`boxTitle`) || p.length;
      return (
        <div
          className={`p-prem`}
          style={{
            color: `var(--ink)`,
            "--pa": s,
            "--hl": s,
            fontSize: c,
          }}
        >
          {fieldValue(`pill`) && (
            <span className={`pm-pill`}>
              <RichText plain={true} text={fieldValue(`pill`)} />
            </span>
          )}
          {fieldValue(`title`) && (
            <h2
              className={`pm-title`}
              style={{
                fontSize: numericValue(fieldValue(`titleSize`), 120),
              }}
            >
              <RichText text={fieldValue(`title`)} />
            </h2>
          )}
          {u && <img className={`pm-hero`} src={u} alt={``} />}
          {f.length > 0 && (
            <div className={`pm-board`}>
              <i className={`pm-clip`} />
              <div className={`pm-paper`}>
                {f.map((e, t) => (
                  <p key={t}>
                    <RichText plain={true} text={e} />
                  </p>
                ))}
              </div>
            </div>
          )}
          {f.length > 0 && m && <i className={`pm-line`} />}
          {m && (
            <div className={`pm-box`}>
              {fieldValue(`boxTitle`) && (
                <div className={`pm-box-h`}>
                  <RichText text={fieldValue(`boxTitle`)} />
                </div>
              )}
              {p.length > 0 && (
                <ul>
                  {p.map((e, t) => (
                    <li key={t}>
                      <svg viewBox={`0 0 40 40`}>
                        <circle
                          cx={`20`}
                          cy={`20`}
                          r={`20`}
                          style={{
                            fill: `var(--pa)`,
                          }}
                        />
                        <path
                          d={`M12 20.5l5.5 5.5L28.5 14`}
                          fill={`none`}
                          stroke={`#0b1d40`}
                          strokeWidth={`3.8`}
                          strokeLinecap={`round`}
                          strokeLinejoin={`round`}
                        />
                      </svg>
                      <span>
                        <RichText plain={true} text={e} />
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {(fieldValue(`msgTop`) ||
            fieldValue(`msgMark`) ||
            fieldValue(`msgBottom`)) && (
            <div className={`pm-msg`}>
              {fieldValue(`msgTop`) && (
                <p>
                  <RichText text={fieldValue(`msgTop`)} />
                </p>
              )}
              {fieldValue(`msgMark`) && (
                <mark>
                  <RichText plain={true} text={fieldValue(`msgMark`)} />
                </mark>
              )}
              {fieldValue(`msgBottom`) && (
                <p>
                  <RichText text={fieldValue(`msgBottom`)} />
                </p>
              )}
            </div>
          )}
          {fieldValue(`button`) && (
            <span className={`pm-btn`}>
              <RichText plain={true} text={fieldValue(`button`)} />
            </span>
          )}
          {d ? (
            <img className={`pm-hands`} src={d} alt={``} />
          ) : (
            <i className={`pm-end`} />
          )}
        </div>
      );
    }
    case `hook`:
      return (
        <div className={`p-center`}>
          {fieldValue(`rays`) !== `off` && (
            <svg
              className={`p-rays`}
              width={`860`}
              height={`700`}
              viewBox={`0 0 860 700`}
              aria-hidden={true}
            >
              <defs>
                <linearGradient
                  id={`p-rayfade`}
                  gradientUnits={`userSpaceOnUse`}
                  x1={`0`}
                  y1={`420`}
                  x2={`0`}
                  y2={`690`}
                >
                  <stop stopColor={themes[block.theme].ink} />
                  <stop
                    offset={`1`}
                    stopColor={themes[block.theme].ink}
                    stopOpacity={`0`}
                  />
                </linearGradient>
              </defs>
              <path d={ln} fill={`url(#p-rayfade)`} />
            </svg>
          )}
          {fieldValue(`badge`) && (
            <div className={`p-year`}>
              <RichText plain={true} text={fieldValue(`badge`)} />
            </div>
          )}
          <div className={`p-asks`}>
            {sn(fieldValue(`lines`)).map((e, t) => (
              <p key={t}>
                <RichText text={e} />
              </p>
            ))}
          </div>
          {fieldValue(`bar`) !== `off` && <i className={`p-vline`} />}
          <div className={`p-peek`}>
            {u && (
              <MotionImage
                className={`p-art`}
                src={u}
                motion={isAnimated(block)}
                live={live}
              />
            )}
            {fieldValue(`banner`) && (
              <div className={`p-banner` + (u ? ` on` : ``)} data-over={true}>
                <RichText plain={true} text={fieldValue(`banner`)} />
              </div>
            )}
          </div>
        </div>
      );
    case `teacher`:
      return (
        <div className={`p-center`}>
          {fieldValue(`greet`) && (
            <p className={`p-greet`}>
              <RichText plain={true} text={fieldValue(`greet`)} />
            </p>
          )}
          {fieldValue(`title`) && (
            <h2 className={`p-intro`}>
              <RichText text={fieldValue(`title`)} />
            </h2>
          )}
          {fieldValue(`deco`) !== `off` && (
            <svg
              className={`p-deco`}
              width={`640`}
              height={`190`}
              viewBox={`0 0 640 190`}
              fill={`none`}
              stroke={accent}
              strokeWidth={`6`}
              strokeLinecap={`round`}
              strokeLinejoin={`round`}
              aria-hidden={true}
            >
              <path
                d={`M8 14C150 6 300 8 470 4M22 30C150 20 300 24 456 18M92 34c-6 60 22 108 78 128M140 168l32-5-12-31`}
              />
            </svg>
          )}
          <div className={`p-photo`}>
            {fieldValue(`photo`) ? (
              <img
                src={fieldValue(`photo`)}
                alt={``}
                style={{
                  height: numericValue(fieldValue(`photoSize`), 600),
                }}
              />
            ) : (
              <div
                className={`p-empty`}
              >{`편집 창에서 강사 사진을 올려주세요`}</div>
            )}
          </div>
          {fieldValue(`career`).trim() && (
            <ul
              className={`p-career`}
              style={{
                fontSize: numericValue(fieldValue(`careerSize`), 27),
              }}
            >
              {sn(fieldValue(`career`)).map((e, t) => {
                let n = /^[-•·]\s*/.exec(e);
                return (
                  <li className={n ? `dot` : ``} key={t}>
                    <RichText text={n ? e.slice(n[0].length) : e} />
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      );
    case `image`:
      return (
        <figure className={`p-figure ` + fieldValue(`fit`)}>
          {u ? (
            <MotionImage src={u} motion={isAnimated(block)} live={live} />
          ) : (
            <div className={`p-empty`}>{`편집 창에서 이미지를 올려주세요`}</div>
          )}
          {fieldValue(`caption`) && (
            <figcaption>
              <RichText plain={true} text={fieldValue(`caption`)} />
            </figcaption>
          )}
        </figure>
      );
  }
}
function BlockPreview({ block, live = false, above = `#ffffff`, palette: r }) {
  if (block.type === `cover`) return <CoverPreview block={block} />;
  let i = themes[block.theme],
    a = block.accent || i.accent,
    o = above.split(`,`),
    s = {
      "--ink": i.ink,
      "--sub": i.sub,
      "--accent": a,
      "--hl": i.dark ? i.hl : a,
      "--bg": i.bg,
      "--card-line": block.theme === `white` ? i.line : `transparent`,
      "--hl-page": i.dark ? i.hl : a,
      "--line": block.accent || i.line,
      "--radius": `${block.radius ?? radiusDefaults[block.type]?.value ?? 0}px`,
      background: blockBackground(block),
      paddingTop: block.type === `promo` ? 0 : block.padTop,
      paddingBottom: block.type === `promo` ? 0 : block.padBottom,
    };
  return (
    <section
      className={`p-block p-t-` + block.type + (block.grad ? ` p-grad` : ``)}
      style={s}
    >
      {Rt(block) && <Decoration color={a} bg={i.bg} dark={i.dark} />}
      {!!block.arch && block.type !== `promo` && (
        <svg
          className={`p-arch`}
          width={860}
          height={block.arch}
          viewBox={`0 0 860 ${block.arch}`}
          aria-hidden={true}
        >
          <path
            d={`M0 0H860V${block.arch}Q430 ${-block.arch} 0 ${block.arch}Z`}
            fill={o.length > 1 ? `url(#arch-${block.id})` : above}
          />
          {o.length > 1 && (
            <defs>
              <linearGradient
                id={`arch-` + block.id}
                gradientUnits={`userSpaceOnUse`}
                x1={`0`}
                y1={`0`}
                x2={860}
                y2={`0`}
              >
                {o.map((e, t) => (
                  <stop offset={t / (o.length - 1)} stopColor={e} key={t} />
                ))}
              </linearGradient>
            </defs>
          )}
        </svg>
      )}
      <BlockContent block={block} accent={a} live={live} palette={r} />
    </section>
  );
}
export { Gift, BlockPreview };
