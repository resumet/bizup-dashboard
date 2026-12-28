import * as React from "react";
import {
  ReactClient,
  ReactDOM,
  domToCanvas,
  preload,
  stripScale,
  loadProp,
  propTypes,
  coverColors,
  fonts,
  coverOutputs,
  fontKeys,
  coverProps,
  wideSize,
  coverSizes,
  mobileScale,
  themes,
  blockContext,
  blockTypes,
  blockColors,
  coverVariants,
} from "./runtime.jsx";
import { Rt, Ut, loadRibbon, isAnimated } from "./motion.jsx";
import { BlockPreview } from "./blocks.jsx";
var fontUrl = new URL(`PretendardVariable-CJuje-Rk.woff2`, import.meta.url)
  .href;
async function optimizeImage(e) {
  let t;
  try {
    t = await createImageBitmap(e);
  } catch {
    throw Error(
      `열 수 없는 이미지입니다. JPG, PNG, WEBP 파일을 사용해 주세요.`,
    );
  }
  let n = Math.min(1, 1720 / t.width, 12e3 / t.height),
    r = document.createElement(`canvas`);
  return (
    (r.width = Math.max(1, Math.round(t.width * n))),
    (r.height = Math.max(1, Math.round(t.height * n))),
    r.getContext(`2d`).drawImage(t, 0, 0, r.width, r.height),
    t.close(),
    r.toDataURL(`image/webp`, 0.92)
  );
}
var hostBridge = window.claude,
  downloads = hostBridge?.use(`downloads`).catch(() => null),
  downloadErrors = {
    declined: `저장을 취소했습니다.`,
    rate_limited: `저장 확인 창이 이미 열려 있거나 요청이 많습니다. 잠시 후 다시 시도해 주세요.`,
    too_large: `파일이 너무 커서 저장하지 못했습니다. 기본 크기나 블록별 저장을 선택해 주세요.`,
  };
async function downloadFile(e, t) {
  let n = t.replace(/[\\/:*?"<>|]/g, `_`);
  if (downloads) {
    let t = await downloads;
    if (!t)
      throw Error(
        `이 화면에서는 파일을 저장할 수 없습니다. Claude에 로그인한 컴퓨터 브라우저에서 열어 주세요.`,
      );
    try {
      await t.save({
        filename: n,
        data: e,
      });
    } catch (e) {
      throw Error(
        downloadErrors[e.code ?? ``] ??
          `파일을 저장하지 못했습니다. 컴퓨터 브라우저에서 다시 시도해 주세요.`,
      );
    }
    return;
  }
  let r = document.createElement(`a`);
  ((r.href = URL.createObjectURL(e)),
    (r.download = n),
    r.click(),
    setTimeout(() => URL.revokeObjectURL(r.href), 6e4));
}
async function readDataUrl(e) {
  if (e.startsWith(`data:`)) return e;
  let t = await fetch(e);
  if (!t.ok) throw Error(`글꼴을 불러오지 못했습니다.`);
  let n = await t.blob();
  return new Promise((e, t) => {
    let r = new FileReader();
    ((r.onload = () => e(r.result)),
      (r.onerror = () => t(r.error)),
      r.readAsDataURL(n));
  });
}
var fontPromise;
function loadFont() {
  return (fontPromise ??= readDataUrl(fontUrl)
    .then(
      (e) =>
        `@font-face{font-family:'Pretendard Variable';font-weight:45 920;src:url(${e}) format('woff2')}`,
    )
    .catch((e) => {
      throw ((fontPromise = void 0), e);
    }));
}
async function embedFont({ family, weight }, n) {
  if (!n) return ``;
  await document.fonts.load(`${weight} 40px '${family}'`, n);
  let r = [...new Set(n)].map((e) => e.codePointAt(0)),
    i = [];
  for (let t of document.styleSheets) {
    let n;
    try {
      n = t.cssRules;
    } catch {
      continue;
    }
    for (let a of n) {
      if (
        !(a instanceof CSSFontFaceRule) ||
        !a.style.getPropertyValue(`font-family`).includes(family)
      )
        continue;
      let n = a.style.getPropertyValue(`unicode-range`),
        o = n.split(`,`).some((e) => {
          let [t, n] = e
            .trim()
            .slice(2)
            .split(`-`)
            .map((e) => parseInt(e, 16));
          return r.some((e) => e >= t && e <= (n ?? t));
        }),
        s = /url\(["']?(data:[^"')]+|[^"')]+\.woff2[^"')]*)/.exec(
          a.style.getPropertyValue(`src`),
        )?.[1];
      o &&
        s &&
        i.push(
          readDataUrl(new URL(s, t.href ?? location.href).href).then(
            (t) =>
              `@font-face{font-family:'${family}';font-weight:${a.style.getPropertyValue(`font-weight`)};src:url(${t}) format('woff2');unicode-range:${n}}`,
          ),
        );
    }
  }
  return (await Promise.all(i)).join(``);
}
var canvasBlob = (e, t, n = 0.92) =>
  new Promise((r, i) =>
    e.toBlob(
      (e) =>
        e
          ? r(e)
          : i(
              Error(
                `이미지가 너무 커서 만들지 못했습니다. 섹션별로 나눠 저장해 보세요.`,
              ),
            ),
      t === `png` ? `image/png` : `image/jpeg`,
      n,
    ),
  );
// The SVG snapshot rounds fractional flex widths. A single extra wrap would
// spill out of the fixed-height clone, so preserve single-line badges.
function preserveBadgeLines(root) {
  const badges = root.querySelectorAll(".p-chip, .p-pill, .pg-pill, .pm-pill, .p-label, .p-lesson header span");
  const singleLine = [...badges].filter(badge => {
    const style = getComputedStyle(badge);
    const contentHeight = badge.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    return contentHeight <= parseFloat(style.lineHeight) + 1;
  });
  for (const badge of singleLine) badge.style.whiteSpace = "nowrap";

  // The snapshot serializes the mode chip's auto margin as pixels. Rounding
  // can push it onto a new flex line without increasing the cloned row height.
  // Preserve the preview's actual positions, including intentional second rows.
  const rows = Array.from(root.querySelectorAll(".p-lesson header > div"), row => {
    const bounds = row.getBoundingClientRect();
    const chips = Array.from(row.children, chip => {
      const rect = chip.getBoundingClientRect();
      return {chip, left:rect.left - bounds.left, top:rect.top - bounds.top, width:rect.width};
    });
    return {row, height:bounds.height, chips};
  });
  for (const {row, height, chips} of rows) {
    Object.assign(row.style, {position:"relative", height:height + "px"});
    for (const {chip, left, top, width} of chips) {
      Object.assign(chip.style, {
        position:"absolute", margin:"0", left:left + "px", top:top + "px", width:width + "px",
      });
    }
  }
}

async function renderForExport(e, t, n) {
  let i = await loadFont();
  for (let e of new Set(t.map(Rt))) e && (await loadRibbon(e));
  for (let e of t)
    if (e.type === `cover`) {
      let t = coverColors(e);
      for (let n of coverProps(e))
        for (let { side: i } of coverVariants(e))
          await loadProp(n.kind, t.prop, t.ink, i);
    }
  let a = document.createElement(`div`);
  ((a.style.cssText = `position:fixed;left:-20000px;top:0;width:860px`),
    document.body.append(a));
  let o = ReactClient.createRoot(a);
  try {
    (ReactDOM.flushSync(() =>
      o.render(
        <React.Fragment>
          {t.map((t) => (
            <BlockPreview block={t} {...blockContext(e, t)} key={t.id} />
          ))}
        </React.Fragment>,
      ),
    ),
      await document.fonts.ready,
      await Promise.all(
        [...a.querySelectorAll(`img`)].map((e) =>
          e.decode().catch(() => {
            throw Error(`이미지 한 장을 읽지 못했습니다. 다시 올려주세요.`);
          }),
        ),
      ));
    let r = await Promise.all(
        fontKeys.map(async (e) => [
          e,
          await embedFont(
            fonts[e],
            [...a.querySelectorAll(`.` + e)].map((e) => e.textContent).join(``),
          ),
        ]),
      ),
      s = [...a.children];
    preserveBadgeLines(a);
    const l = s.map((e) => Math.ceil(e.getBoundingClientRect().height));
    (s.forEach((e, t) => {
      e.style.height = l[t] + `px`;
    }),
      await n(
        s.map((n, a) => ({
          node: n,
          block: t[a],
          above: blockContext(e, t[a]).above,
          height: l[a],
          font: {
            cssText:
              i +
              r.map(([e, t]) => (n.querySelector(`.` + e) ? t : ``)).join(``),
          },
        })),
      ));
  } finally {
    (o.unmount(), a.remove());
  }
}
function createCanvas(e, t) {
  let n = document.createElement(`canvas`);
  return ((n.width = e), (n.height = t), n);
}
async function preparePromo({ block }) {
  let { drawPromo: t, loadPromoFonts: n } = await preload(
    async () => {
      let { drawPromo: e, loadPromoFonts: t } = await import(`./promo.js`);
      return {
        drawPromo: e,
        loadPromoFonts: t,
      };
    },
    ["./RoomEnvironment-UxE1hyBf.js", "./preload-helper-DUTjbZNf.js"],
    import.meta.url,
  );
  return (
    await n(block),
    (n, r) => {
      t(n, block, r);
    }
  );
}
// Keep each temporary RGBA surface near 128 MiB or less where possible.
// Never render below the requested output resolution.
function sampleScale(height, outputScale) {
  const limit = Math.floor(Math.sqrt((32 * 1024 * 1024) / (860 * height)));
  return Math.max(outputScale, Math.min(4, limit, Math.floor(16384 / height)));
}

// Keep flex/grid sizing and text wrapping in CSS instead of baking rounded
// computed widths and margins into every element of the SVG snapshot.
function previewStyles() {
  const sheet = [...document.styleSheets].find(s => s.href &&
    new URL(s.href).origin === location.origin && /\/assets\/index-[\w-]+\.css$/.test(new URL(s.href).pathname));
  return sheet && [...sheet.cssRules].map(rule => rule.cssText).join("\n");
}

function copyPreview(sheet, css) {
  if (!css) return;
  const preview = document.getElementById("b-" + sheet.block.id)?.querySelector(":scope > .p-block");
  const source = preview && isAnimated(sheet.block) === "none" ? preview : sheet.node;
  if (source.querySelector("canvas, video")) return;
  return clone => {
    const style = document.createElement("style");
    style.textContent = css;
    clone.className = source.className;
    clone.style.cssText = source.style.cssText;
    clone.style.height = sheet.height + "px";
    clone.replaceChildren(style, ...source.cloneNode(true).childNodes);
  };
}

async function captureBlock(e, t, css) {
  if (e.block.type !== `promo`)
    return domToCanvas(e.node, {
      width: 860,
      height: e.height,
      scale: t,
      font: e.font,
      onCloneNode: copyPreview(e, css),
    });
  let n = createCanvas(860 * t, e.height * t),
    r = n.getContext(`2d`);
  r.imageSmoothingQuality = "high";
  return (r.scale(t, t), (await preparePromo(e))(r, 0), n);
}
function Ai(e, t, n) {
  let { w: r, h: i } = coverSizes[coverVariants(e.block)[t].side];
  return domToCanvas(e.node.querySelectorAll(`[data-cover]`)[t], {
    width: r,
    height: i,
    scale: n,
    font: e.font,
    style: {
      transform: `none`,
      left: `0`,
      top: `0`,
    },
  });
}
async function ji(e) {
  let t = [...e.node.querySelectorAll(`.p-cover-props img`)].filter(
    (e) => !propTypes[e.dataset.kind].flat,
  );
  if (!t.length) return;
  let { renderProp: n } = await preload(
      async () => {
        let { renderProp: e } = await import(`./props3d-Dl2s72rU.js`);
        return {
          renderProp: e,
        };
      },
      ["./props3d-Dl2s72rU.js", "./RoomEnvironment-UxE1hyBf.js"],
      import.meta.url,
    ),
    r = coverColors(e.block).prop,
    i = new Map();
  for (let e of t) {
    let t = e.dataset.kind;
    (i.has(t) || i.set(t, n(t, r, 2e3)), (e.src = i.get(t)), await e.decode());
  }
}
var maxCoverBytes = 5e6;
async function Ni(e, t, r, i = ``) {
  let a = [],
    o = (e) => e.mobile || e.side === `strip`,
    s = false;
  for (let c of coverOutputs(e.block).sort((e, t) => +o(e) - o(t))) {
    if (i && c.label !== i) continue;
    o(c) && !s && (await ji(e), (s = true));
    let l = await Ai(
        e,
        c.index,
        c.mobile
          ? mobileScale
          : c.side === `og`
            ? 1200 / 1280
            : c.side === `tall`
              ? 1
              : c.side === `strip`
                ? stripScale
                : t / wideSize.w,
      ),
      u = await canvasBlob(l, r),
      d = r;
    for (let e = 0.92; o(c) && u.size > maxCoverBytes && e > 0.5; e -= 0.1)
      ((u = await canvasBlob(l, `jpg`, e)), (d = `jpg`));
    (a.push([`대표이미지${c.name}`, d, u]), (l.width = l.height = 0));
  }
  return a;
}
async function saveZip(t, n) {
  let { default: r } = await preload(
      async () => {
        let { default: t } = await import(`./jszip.min-D3oHJpOE.js`);
        return {
          default: t,
        };
      },
      ["./jszip.min-D3oHJpOE.js", "./rolldown-runtime-9C0vUP4u.js"],
      import.meta.url,
    ),
    i = new r();
  for (let [e, n] of t) i.file(e, n);
  await downloadFile(
    await i.generateAsync({
      type: `blob`,
    }),
    n + `.zip`,
  );
}
async function exportCover(e, t, n, r, i) {
  let a = e.name.trim() || `상세페이지`;
  await renderForExport(e.blocks, [t], async ([e]) => {
    let t = await Ni(e, n, r, i);
    t.length === 1
      ? await downloadFile(t[0][2], `${a}-${t[0][0]}.${t[0][1]}`)
      : await saveZip(
          t.map(([e, t, n]) => [`${e}.${t}`, n]),
          a + `-대표이미지`,
        );
  });
}
async function Ii(e, t = 1) {
  if (e.block.type === `promo`) return preparePromo(e);
  let n = isAnimated(e.block),
    r = n === `none` ? null : e.node.querySelector(`[data-art]`);
  r && (r.style.visibility = `hidden`);
  let i = await domToCanvas(e.node, {
    width: 860,
    height: e.height,
    scale: t,
    font: e.font,
  });
  r && (r.style.visibility = ``);
  let a = e.node.getBoundingClientRect(),
    o = r?.getBoundingClientRect(),
    s = r && e.node.querySelector(`[data-over]`),
    c = s?.getBoundingClientRect(),
    l =
      s && c
        ? await domToCanvas(s, {
            width: c.width,
            height: c.height,
            scale: 2,
            font: e.font,
            style: {
              margin: `0`,
            },
          })
        : null,
    u = (t, s) => {
      if ((t.drawImage(i, 0, 0, 860, e.height), !r || !o)) return;
      let { r: u, y: d, s: f } = Ut(n, s);
      (t.save(),
        t.translate(
          o.left - a.left + o.width / 2,
          o.top - a.top + o.height / 2 + d,
        ),
        t.rotate((u * Math.PI) / 180),
        t.scale(f, f),
        t.drawImage(r, -o.width / 2, -o.height / 2, o.width, o.height),
        t.restore(),
        l &&
          c &&
          t.drawImage(l, c.left - a.left, c.top - a.top, c.width, c.height));
    };
  return (
    (u.free = () => {
      ((i.width = 0), l && (l.width = 0));
    }),
    u
  );
}
var ditherPattern = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(
  (e) => (e - 7.5) * 0.7,
);
async function encodeGif(t, n, r) {
  let {
      GIFEncoder: i,
      quantize: a,
      applyPalette: o,
    } = await preload(
      async () => {
        let {
          GIFEncoder: t,
          quantize: n,
          applyPalette: r,
        } = await import(`./gifenc-yI18X69U.js`).then(
          (module) => module.default,
        );
        return {
          GIFEncoder: t,
          quantize: n,
          applyPalette: r,
        };
      },
      ["./gifenc-yI18X69U.js", "./rolldown-runtime-9C0vUP4u.js"],
      import.meta.url,
    ),
    s = await Ii(t),
    c = n / 860,
    l = Math.round(t.height * c),
    u = createCanvas(n, l).getContext(`2d`, {
      willReadFrequently: true,
    });
  u.imageSmoothingQuality = `high`;
  let d = (e) => (
      u.setTransform(c, 0, 0, l / t.height, 0, 0),
      s(u, e / 36),
      u.getImageData(0, 0, n, l).data
    ),
    f = [0, 1, 2, 3, 4, 5].map((e) => Math.floor((e * 36) / 6)),
    p = Math.max(1, Math.round((n * l * f.length) / 4e5)),
    m = [];
  for (let e of f) {
    let t = d(e);
    for (let n = (e % p) * 4; n < t.length; n += p * 4)
      m.push(t[n], t[n + 1], t[n + 2], 255);
  }
  let h = themes[t.block.theme],
    g = [
      ...new Set([
        h.bg,
        h.bgTop,
        `#ffffff`,
        h.ink,
        t.block.accent || h.accent,
        ...(t.block.grad ? blockColors(t.block) : []),
        ...(t.block.arch ? t.above.split(`,`) : []),
      ]),
    ].map((e) => [1, 3, 5].map((t) => parseInt(e.slice(t, t + 2), 16))),
    _ = [...g, ...a(new Uint8ClampedArray(m), 255 - g.length)],
    v = new Set(g.map(([e, t, n]) => (e << 16) | (t << 8) | n)),
    y = (e) => {
      for (let t = 0, r = 0; t < e.length; t += 4, r++) {
        if (v.has((e[t] << 16) | (e[t + 1] << 8) | e[t + 2])) continue;
        let i = ditherPattern[((r % n) % 4) + ((r / n) & 3) * 4];
        ((e[t] += i), (e[t + 1] += i), (e[t + 2] += i));
      }
      return e;
    },
    b = _.length,
    x = [..._, [0, 0, 0]],
    S = i(),
    C;
  for (let e = 0; e < 36; e++) {
    let t = o(y(d(e)), _),
      i = t;
    if (C) {
      i = new Uint8Array(t);
      for (let e = 0; e < i.length; e++) t[e] === C[e] && (i[e] = b);
    }
    (S.writeFrame(i, n, l, {
      palette: e ? void 0 : x,
      delay: 80,
      repeat: 0,
      transparent: e > 0,
      transparentIndex: b,
      dispose: 1,
    }),
      (C = t),
      r(e + 1),
      await new Promise((e) => setTimeout(e)));
  }
  return (
    S.finish(),
    new Blob([S.bytes()], {
      type: `image/gif`,
    })
  );
}
async function exportGif(e, t, n, r) {
  let i = 0;
  return (
    await renderForExport(e.blocks, [t], async ([a]) => {
      let o = await encodeGif(a, n, (e) => r(`36장면 중 ${e}장면 완료`));
      ((i = o.size),
        await downloadFile(
          o,
          `${e.name.trim() || `상세페이지`}-${blockTypes[t.type].name}.gif`,
        ));
    }),
    i
  );
}
async function exportImages(e, t, n) {
  const css = previewStyles();
  let r = e.blocks.filter((e) => !e.hidden);
  if (!r.length) throw Error(`저장할 블록이 없습니다.`);
  await renderForExport(e.blocks, r, async (r) => {
    let i = [],
      a = r.filter((e) => e.block.type === `cover`);
    for (let e of r) {
      if (a.includes(e)) continue;
      let n = t.split === `gif` && isAnimated(e.block) !== `none`,
        r = i.at(-1);
      r && t.split !== `blocks` && !n && !r.gif
        ? r.sheets.push(e)
        : i.push({
            sheets: [e],
            gif: n,
          });
    }
    let o = [],
      s = 0,
      c = [];
    for (let [e, r] of a.entries()) {
      n(`대표이미지 만드는 중`);
      for (let [n, i, a] of await Ni(
        r,
        t.scale === 2 ? 1920 : wideSize.w,
        t.format,
      ))
        c.push([`${n}${e ? `-` + (e + 1) : ``}.${i}`, a]);
      s++;
    }
    for (let e of i) {
      let i = String(o.length + 1).padStart(2, `0`),
        a = blockTypes[e.sheets[0].block.type].name,
        c = (e = ``) => n(`${r.length}개 블록 중 ${s}개 완료${e}`);
      if ((c(), e.gif)) {
        (o.push([
          `${i}-${a}.gif`,
          await encodeGif(e.sheets[0], 860, (e) => c(` (GIF ${e}/36)`)),
        ]),
          s++);
        continue;
      }
      let l = e.sheets.reduce((e, t) => e + t.height, 0);
      if (l * t.scale > 65e3)
        throw Error(
          `한 장으로 저장하기에는 페이지가 너무 깁니다. 기본 크기나 블록별 저장을 선택해 주세요.`,
        );
      let u = createCanvas(860 * t.scale, l * t.scale),
        d = u.getContext(`2d`),
        f = 0;
      try {
        d.imageSmoothingEnabled = true;
        d.imageSmoothingQuality = "high";
        for (const sheet of e.sheets) {
          const sample = await captureBlock(sheet, sampleScale(sheet.height, t.scale), css);
          try {
            d.drawImage(sample, 0, f * t.scale, u.width, sheet.height * t.scale);
          } finally {
            sample.width = sample.height = 0;
          }
          f += sheet.height;
          s++;
          c();
        }
        o.push([
          `${i}-${e.sheets.length > 1 ? `이미지` : a}.${t.format}`,
          await canvasBlob(u, t.format, 0.97),
        ]);
      } finally {
        u.width = u.height = 0;
      }
    }
    let l = e.name.trim() || `상세페이지`;
    if (t.split === `one`) {
      if (!c.length) {
        await downloadFile(o[0][1], `${l}.${t.format}`);
        return;
      }
      o[0] && (o[0][0] = `상세페이지.${t.format}`);
    }
    c.length === 1 && !o.length
      ? await downloadFile(c[0][1], `${l}-${c[0][0]}`)
      : await saveZip([...c, ...o], l);
  });
}
export {
  hostBridge,
  downloadFile,
  Ai,
  exportCover,
  Ii,
  exportGif,
  optimizeImage,
  renderForExport,
  createCanvas,
  exportImages,
};
