import * as React from "react";
import { plainText } from "./runtime.jsx";
var textWidth = (e) =>
  [...e].reduce(
    (e, t) => e + (t === ` ` ? 0.24 : /[　-힯]/.test(t) ? 0.87 : 0.6),
    0,
  );
function fitText(e, t, n, r) {
  let i = n,
    a = (e) => {
      let n = 1,
        a = 0;
      for (let o of e.split(/\s+/)) {
        let e = textWidth(o) * i;
        if (e > t) return r + 1;
        a && a + e + i * 0.24 > t
          ? (n++, (a = e))
          : (a += e + (a ? i * 0.24 : 0));
      }
      return n;
    };
  for (; i > 4.5 && e.reduce((e, t) => e + a(t), 0) > r;) i -= 0.25;
  return i;
}
var Dt = {
    bagel: [1.08, 1],
    brush: [1, 1.3],
    blackhan: [1.1, 1],
    hahmlet: [1.12, 1],
  },
  Ot = (e, t, n, r, i) => {
    let [a, o] = Dt[e] ?? [1, 1];
    return fitText(t, n / a, r, i) * o;
  };
function FittedText({ rows, width, max, limit, font, className = ``, style }) {
  return (
    <div
      className={`p-book-title ${className} ${font}`}
      style={{
        fontSize: `${Ot(font, rows, width, max, limit)}em`,
        ...style,
      }}
    >
      {rows.map((e, t) => (
        <span className={t ? `` : `first`} key={t}>
          {e}
        </span>
      ))}
    </div>
  );
}
var BookDrawing = ({ w: e, h: t, children: n }) => (
    <svg
      className={`p-book-draw`}
      viewBox={`0 0 ${e} ${t}`}
      preserveAspectRatio={`none`}
    >
      {n}
    </svg>
  ),
  jt = (e, t, n, r = {}) => ({
    position: `absolute`,
    left: `${e / n}em`,
    top: `${t / n}em`,
    fontSize: `${n}em`,
    ...r,
  }),
  Mt = `#f9747b`,
  Nt = `#5a55ec`,
  Pt = `#fbc84f`,
  Ft = [
    [14, 35, 56],
    [13, 34, 55],
  ]
    .flatMap((e, t) =>
      [0, 1].map((n) => ({
        xs: e,
        y: 62 + (n * 2 + t) * 11.5,
      })),
    )
    .sort((e, t) => e.y - t.y)
    .flatMap(({ xs: e, y: t }, n) =>
      e.map((e, r) => ({
        x: e,
        y: r === 1 ? t - 2 : t,
        top: [
          [Mt, Nt, Mt],
          [Pt, Mt, Pt],
          [Nt, Pt, Nt],
          [Mt, Nt, Mt],
        ][n][r],
        low: [
          [Pt, Mt, Pt],
          [Nt, Mt, Nt],
          [Pt, Nt, Pt],
          [Mt, Pt, Mt],
        ][n][r],
      })),
    ),
  It = Array.from(
    {
      length: 46,
    },
    (e, t) => {
      let n = (t * 37) % 90,
        r = (t * 53) % 90,
        i = t * 2.4,
        a = 3 + ((t * 7) % 17);
      return `M${n} ${r}l${(Math.cos(i) * a).toFixed(1)} ${(Math.sin(i) * a).toFixed(1)}`;
    },
  ).join(``);
function Book({ kind, title, no, brand, height, font = `` }) {
  let o = title
      .split(
        `
`,
      )
      .map((e) => plainText(e).trim())
      .filter(Boolean),
    s = (t, n, r) => (
      <div
        className={`p-book b-` + kind}
        style={{
          fontSize: height / n,
          width: `${t}em`,
          height: `${n}em`,
        }}
      >
        {r}
      </div>
    ),
    c = (e, t = 73, n = 108) =>
      s(
        t,
        n,
        <React.Fragment>
          <i className={`p-book-shadow`} />
          <i className={`p-book-back`} />
          <i className={`p-book-pages`} />
          <div className={`p-book-cover`}>{e}</div>
        </React.Fragment>,
      );
  if (kind === `retro`)
    return c(
      <React.Fragment>
        <BookDrawing w={68} h={98}>
          {Ft.map((e, t) => (
            <g key={t}>
              <path d={`M${e.x - 10} ${e.y}a10 10 0 0 1 20 0z`} fill={e.top} />
              <circle cx={e.x} cy={e.y} r={`5`} fill={`#fff`} />
              <path d={`M${e.x - 5} ${e.y}a5 5 0 0 0 10 0z`} fill={e.low} />
            </g>
          ))}
        </BookDrawing>
        <FittedText
          font={font}
          rows={o}
          width={56}
          max={11}
          limit={4}
          className={`mid`}
          style={{
            position: `absolute`,
            left: 0,
            right: 0,
            top: `.45em`,
            padding: `0 .45em 0 .6em`,
          }}
        />
        <span style={jt(6, 46, 2.5)}>{no}</span>
        <span
          style={jt(0, 46, 2.5, {
            left: `auto`,
            right: `2em`,
          })}
        >
          {brand || `PDF E-BOOK`}
        </span>
        <i className={`p-book-groove`} />
      </React.Fragment>,
    );
  if (kind === `soft`) {
    let e = (
      <BookDrawing w={66} h={100}>
        <path d={`M0 48V100H50z`} fill={`#fbfbfb`} />
        {Array.from(
          {
            length: 24,
          },
          (e, t) => {
            let n = 0.8 + t * 2.6,
              r = 20 + n * 1.2;
            return (
              <path
                d={`M${n} ${r}V${Math.min(100, 50 + n * 1.04)}`}
                stroke={`#fbfbfb`}
                strokeWidth={`1.1`}
                strokeLinecap={`round`}
                key={t}
              />
            );
          },
        )}
      </BookDrawing>
    );
    return s(
      82,
      110,
      <React.Fragment>
        <div
          className={`p-book-face soft`}
          style={{
            left: `12em`,
            top: `2em`,
          }}
        >
          {e}
          <i className={`p-book-groove`} />
        </div>
        <div
          className={`p-book-face soft`}
          style={{
            left: `3em`,
            top: `6em`,
          }}
        >
          {e}
          <span style={jt(14, 6, 2.5)}>{no}</span>
          <span
            style={jt(0, 6, 2.5, {
              left: `auto`,
              right: `2em`,
            })}
          >
            {brand}
          </span>
          <i
            style={{
              position: `absolute`,
              left: `14em`,
              right: 0,
              top: `11.5em`,
              height: `.35em`,
              background: `#17181b`,
            }}
          />
          <div
            style={{
              position: `absolute`,
              left: `13.5em`,
              right: `3em`,
              top: `20em`,
              height: `64em`,
              display: `flex`,
              flexDirection: `column`,
              justifyContent: `center`,
            }}
          >
            <FittedText
              font={font}
              rows={o}
              width={48}
              max={13}
              limit={4}
              className={`heavy`}
            />
            <span
              style={{
                marginTop: `1em`,
                fontSize: `4em`,
                fontWeight: 700,
                letterSpacing: `.32em`,
              }}
            >{`E-BOOK`}</span>
          </div>
          <i className={`p-book-groove`} />
        </div>
      </React.Fragment>,
    );
  }
  if (kind === `diagonal`)
    return c(
      <React.Fragment>
        <BookDrawing w={71} h={102.6}>
          <path d={`M0 84L71 44V102.6H0z`} fill={`#ff6a69`} />
          <path d={`M0 90L71 50V66L0 106z`} fill={`#f8cfb2`} />
          <path d={`M35 80L49 72 68 102.6H48z`} fill={`#f8cfb2`} />
        </BookDrawing>
        <FittedText
          font={font}
          rows={o}
          width={47}
          max={10}
          limit={4}
          style={{
            position: `absolute`,
            left: 0,
            top: 0,
            width: `100%`,
            padding: `.65em 1.2em 0 .85em`,
          }}
        />
        <span
          style={jt(9, 60, 2.8, {
            fontWeight: 600,
          })}
        >
          {brand}
        </span>
        <span style={jt(9, 65, 2.5)}>{`PDF E-BOOK`}</span>
        <span className={`p-book-no`}>{no}</span>
        <i className={`p-book-groove`} />
      </React.Fragment>,
    );
  if (kind === `collage`)
    return c(
      <React.Fragment>
        <BookDrawing w={68} h={98}>
          <path d={`M68 0V14L50 12z`} fill={`#ee9b6b`} />
          <path d={`M68 3a7 7 0 0 0 0 14z`} fill={`#2f8fb0`} />
          <circle cx={`52`} cy={`14`} r={`3.2`} fill={`#fff`} />
          <path d={`M57 12a7 7 0 0 1 0 14z`} fill={`#2f8fb0`} />
          <circle cx={`17`} cy={`27`} r={`6`} fill={`#fff`} />
          <path d={`M31 18a13.5 13.5 0 0 1 0 27z`} fill={`#2f8fb0`} />
          <path
            d={`M33 43c1-8 3-13 7-18M34 37c-3-2-3-6-2-9 3 2 4 5 2 9zM36 34c4 0 7-2 8-5-4-1-7 1-8 5z`}
            fill={`#fff`}
            stroke={`#fff`}
            strokeWidth={`.7`}
          />
          <path d={`M27 34a14 14 0 0 0 0 28z`} fill={`#fff`} />
          <path d={`M6 60L38 56 8 80z`} fill={`#2f8fb0`} />
          <path d={`M0 60a8.5 8.5 0 0 1 0 17z`} fill={`#fff`} />
          <circle cx={`37`} cy={`55`} r={`5.5`} fill={`#ee9b6b`} />
          <path d={`M0 98L11 82 24 98z`} fill={`#ee9b6b`} />
          <path
            d={`M7 97c1-5 2-8 4-11M12 97c0-4 1-6 2-8M17 97c0-2 0-4 1-5`}
            fill={`none`}
            stroke={`#fff`}
            strokeWidth={`1`}
            strokeLinecap={`round`}
          />
        </BookDrawing>
        <span
          style={jt(0, 24, 2.8, {
            left: `auto`,
            right: `1.6em`,
            top: `10.5em`,
            letterSpacing: `.12em`,
          })}
        >
          {brand || `E-BOOK`}
        </span>
        <span style={jt(27.5, 95, 2.6)}>{no}</span>
        <FittedText
          font={font}
          rows={o}
          width={40}
          max={8.5}
          limit={3}
          className={`heavy`}
          style={{
            position: `absolute`,
            left: 0,
            right: 0,
            bottom: `${11.5 / Ot(font, o, 40, 8.5, 3)}em`,
            paddingLeft: `${27 / Ot(font, o, 40, 8.5, 3)}em`,
            paddingRight: `.2em`,
          }}
        />
        <i className={`p-book-groove`} />
      </React.Fragment>,
    );
  if (kind === `square`) {
    let e = o.slice(0, 1),
      t = o.slice(1);
    return c(
      <React.Fragment>
        <BookDrawing w={88} h={88}>
          <defs>
            <linearGradient id={`p-glass`} x1={`0`} y1={`0`} x2={`1`} y2={`1`}>
              <stop stopColor={`#fff`} />
              <stop offset={`.35`} stopColor={`#9a9a9a`} />
              <stop offset={`.6`} stopColor={`#4b4b4b`} />
              <stop offset={`1`} stopColor={`#d5d5d5`} />
            </linearGradient>
          </defs>
          <path d={It} stroke={`#fff`} strokeWidth={`.18`} opacity={`.45`} />
          <path
            d={`M0 0h16l-5 4-7 1-1 6-3 3zM88 88V70l-4 5-1 6-9 3-4 4zM70 0l6 3 5-1 7 5V0z`}
            fill={`#fff`}
            opacity={`.28`}
          />
          <path
            d={`M8.5 13H83M8.5 68H83`}
            stroke={`#fff`}
            strokeWidth={`.3`}
            opacity={`.7`}
          />
          <g transform={`translate(64 55)`}>
            {[0, 72, 144, 216, 288].map((e) => (
              <rect
                x={`-4`}
                y={`-17`}
                width={`8`}
                height={`19`}
                rx={`4`}
                fill={`url(#p-glass)`}
                transform={`rotate(${e})`}
                key={e}
              />
            ))}
            <circle r={`5`} fill={`#8c8c8c`} />
            <circle
              cx={`-1.5`}
              cy={`-2`}
              r={`2`}
              fill={`#fff`}
              opacity={`.7`}
            />
          </g>
        </BookDrawing>
        <span style={jt(8.5, 5.5, 3)}>{no}</span>
        <span
          style={jt(0, 5.5, 3, {
            left: `auto`,
            right: `1.7em`,
          })}
        >
          {brand}
        </span>
        <div
          style={{
            position: `absolute`,
            left: `8.5em`,
            right: `3em`,
            top: `15.5em`,
          }}
        >
          <FittedText
            font={font}
            rows={e}
            width={73}
            max={16}
            limit={2}
            className={`heavy`}
          />
          {t.length > 0 && (
            <FittedText
              font={font}
              rows={t}
              width={44}
              max={font ? 6 : 7}
              limit={3}
              className={`heavy`}
              style={{
                marginTop: `.5em`,
                width: `${46 / Ot(font, t, 44, font ? 6 : 7, 3)}em`,
              }}
            />
          )}
        </div>
        <b
          style={jt(0, 70.5, 13, {
            left: `.62em`,
            whiteSpace: `nowrap`,
            fontWeight: 900,
            lineHeight: 1.1,
            letterSpacing: `-.04em`,
          })}
        >{`PDF BOOK`}</b>
        <i className={`p-book-groove`} />
      </React.Fragment>,
      90,
      93.4,
    );
  }
  if (kind === `minimal`)
    return c(
      <React.Fragment>
        <BookDrawing w={71} h={102.6}>
          <path
            d={`M0 0H71V27H0z`}
            style={{
              fill: `var(--accent)`,
            }}
          />
          <path d={`M0 27H71V28H0z`} fill={`#17181b`} />
          <path d={`M9 81H23V81.6H9z`} fill={`#17181b`} />
        </BookDrawing>
        <span
          style={jt(9, 8, 2.6, {
            color: `#fff`,
            letterSpacing: `.2em`,
          })}
        >{`PDF GUIDE`}</span>
        <span
          style={jt(0, 8, 2.6, {
            left: `auto`,
            right: `2.4em`,
            color: `#fff`,
          })}
        >
          {no}
        </span>
        <div
          style={{
            position: `absolute`,
            left: `9em`,
            right: `6em`,
            top: `36em`,
          }}
        >
          <FittedText
            font={font}
            rows={o}
            width={54}
            max={10}
            limit={4}
            className={`heavy`}
          />
        </div>
        <span
          style={jt(9, 88, 3, {
            fontWeight: 800,
          })}
        >
          {brand}
        </span>
        <i className={`p-book-groove`} />
      </React.Fragment>,
    );
  if (kind === `darkgold`)
    return c(
      <React.Fragment>
        <BookDrawing w={71} h={102.6}>
          <path
            d={`M8 5H66V97.6H8z`}
            fill={`none`}
            stroke={`#d9b45a`}
            strokeWidth={`.5`}
          />
          <path
            d={`M10 7H64V95.6H10z`}
            fill={`none`}
            stroke={`#d9b45a`}
            strokeWidth={`.22`}
          />
          <path
            d={`M37 22.5l1.6 1.6-1.6 1.6-1.6-1.6zM24 24.1H34M40 24.1H50M37 76.5l1.6 1.6-1.6 1.6-1.6-1.6zM24 78.1H34M40 78.1H50`}
            fill={`#d9b45a`}
            stroke={`#d9b45a`}
            strokeWidth={`.25`}
          />
        </BookDrawing>
        <span
          style={jt(0, 14, 2.4, {
            left: `3em`,
            right: 0,
            textAlign: `center`,
            letterSpacing: `.32em`,
            color: `#d9b45a`,
          })}
        >{`PREMIUM E-BOOK`}</span>
        <div
          style={{
            position: `absolute`,
            left: `12em`,
            right: `8em`,
            top: `28em`,
            bottom: `28em`,
            display: `flex`,
            alignItems: `center`,
            justifyContent: `center`,
          }}
        >
          <FittedText
            font={font}
            rows={o}
            width={50}
            max={9}
            limit={4}
            className={`mid`}
          />
        </div>
        <span
          style={jt(0, 84, 2.6, {
            left: `3em`,
            right: 0,
            textAlign: `center`,
            color: `#d9b45a`,
            letterSpacing: `.12em`,
          })}
        >
          {brand || no}
        </span>
      </React.Fragment>,
    );
  if (kind === `note`)
    return c(
      <React.Fragment>
        <BookDrawing w={71} h={102.6}>
          <path
            d={
              Array.from(
                {
                  length: 26,
                },
                (e, t) => `M0 ${4 + t * 4}H71`,
              ).join(``) +
              Array.from(
                {
                  length: 18,
                },
                (e, t) => `M${3 + t * 4} 0V102.6`,
              ).join(``)
            }
            stroke={`#bcd6e6`}
            strokeWidth={`.14`}
          />
          <path d={`M12.5 0V102.6`} stroke={`#f29b9b`} strokeWidth={`.35`} />
        </BookDrawing>
        <span
          style={jt(16, 9, 2.6, {
            letterSpacing: `.18em`,
          })}
        >{`WORKBOOK`}</span>
        <span
          style={jt(0, 8.4, 2.6, {
            left: `auto`,
            right: `2.4em`,
            border: `.12em solid #17181b`,
            borderRadius: `.4em`,
            padding: `.1em .5em`,
          })}
        >
          {no}
        </span>
        <div
          style={{
            position: `absolute`,
            left: `16em`,
            right: `6em`,
            top: `32em`,
          }}
        >
          <FittedText
            font={font}
            rows={o}
            width={48}
            max={9.5}
            limit={4}
            className={`heavy`}
          />
        </div>
        <span
          style={jt(16, 88, 3, {
            fontWeight: 800,
          })}
        >
          {brand}
        </span>
        <i className={`p-book-groove`} />
      </React.Fragment>,
    );
  if (kind === `bold`)
    return c(
      <React.Fragment>
        <b
          style={jt(4, -6, 40, {
            fontWeight: 900,
            color: `transparent`,
            WebkitTextStroke: `.012em #ffffff70`,
            letterSpacing: `-.06em`,
            lineHeight: 1,
            whiteSpace: `nowrap`,
          })}
        >{`PDF`}</b>
        <span
          style={jt(9, 8, 2.6, {
            color: `#fff`,
            letterSpacing: `.2em`,
          })}
        >{`E-BOOK`}</span>
        <span
          style={jt(0, 8, 2.6, {
            left: `auto`,
            right: `2.4em`,
            color: `#fff`,
          })}
        >
          {no}
        </span>
        <div
          style={{
            position: `absolute`,
            left: `9em`,
            right: `6em`,
            bottom: `17em`,
            color: `#fff`,
          }}
        >
          <FittedText
            font={font}
            rows={o}
            width={54}
            max={11}
            limit={4}
            className={`heavy`}
          />
        </div>
        <i
          style={{
            position: `absolute`,
            left: `9em`,
            bottom: `12em`,
            width: `14em`,
            height: `.6em`,
            background: `#fff`,
          }}
        />
        <span
          style={jt(9, 92, 3, {
            color: `#fff`,
            fontWeight: 700,
          })}
        >
          {brand}
        </span>
        <i className={`p-book-groove`} />
      </React.Fragment>,
    );
  if (kind === `stripe`)
    return c(
      <React.Fragment>
        <BookDrawing w={71} h={102.6}>
          {Array.from(
            {
              length: 11,
            },
            (e, t) => (
              <path
                d={`M${-24 + t * 9} 102.6L${t * 9 + 8} 68H${t * 9 + 12.5}L${-19.5 + t * 9} 102.6z`}
                style={{
                  fill: t % 2 ? `#ffffff` : `var(--accent)`,
                }}
                opacity={t % 2 ? 0.85 : 1}
                key={t}
              />
            ),
          )}
        </BookDrawing>
        <span
          style={jt(9, 8, 2.6, {
            color: `#fff`,
            letterSpacing: `.2em`,
          })}
        >{`PDF E-BOOK`}</span>
        <span
          style={jt(0, 8, 2.6, {
            left: `auto`,
            right: `2.4em`,
            color: `#fff`,
          })}
        >
          {no}
        </span>
        <div
          style={{
            position: `absolute`,
            left: `9em`,
            right: `6em`,
            top: `19em`,
            color: `#fff`,
          }}
        >
          <FittedText
            font={font}
            rows={o}
            width={54}
            max={10}
            limit={4}
            className={`heavy`}
          />
        </div>
        <span
          style={jt(9, 60, 3, {
            color: `#ffffffcc`,
            fontWeight: 600,
          })}
        >
          {brand}
        </span>
        <i className={`p-book-groove`} />
      </React.Fragment>,
    );
  if (kind === `sunrise`)
    return c(
      <React.Fragment>
        <BookDrawing w={71} h={102.6}>
          <circle
            cx={`48`}
            cy={`30`}
            r={`21`}
            style={{
              fill: `var(--accent)`,
            }}
            opacity={`.88`}
          />
          <circle cx={`63`} cy={`93`} r={`11`} fill={`#ffd35c`} />
          <path
            d={`M0 50c10-4 18 4 28 0s18-4 28 0 12 2 15 0`}
            fill={`none`}
            stroke={`#17181b`}
            strokeWidth={`.5`}
          />
        </BookDrawing>
        <span
          style={jt(9, 8, 2.6, {
            letterSpacing: `.2em`,
          })}
        >{`E-BOOK`}</span>
        <span
          style={jt(9, 13, 2.6, {
            background: `#17181b`,
            color: `#fff`,
            borderRadius: `99em`,
            padding: `.25em .8em`,
          })}
        >
          {no}
        </span>
        <div
          style={{
            position: `absolute`,
            left: `9em`,
            right: `8em`,
            top: `57em`,
          }}
        >
          <FittedText
            font={font}
            rows={o}
            width={52}
            max={9.5}
            limit={3}
            className={`heavy`}
          />
        </div>
        <span
          style={jt(9, 93, 2.8, {
            fontWeight: 700,
          })}
        >
          {brand}
        </span>
        <i className={`p-book-groove`} />
      </React.Fragment>,
    );
  return c(
    <React.Fragment>
      <b className={`p-book-mark`}>{`PDF`}</b>
      <span className={`p-book-top`}>
        {`PDF`}
        <br />
        {`E-BOOK`}
      </span>
      <span className={`p-book-no`}>{no}</span>
      <FittedText font={font} rows={o} width={52} max={9.5} limit={4} />
      <i className={`p-book-rule`} />
      <div className={`p-book-foot`}>
        <i />
        {brand && <span>{brand}</span>}
      </div>
    </React.Fragment>,
  );
}
export { Book };
