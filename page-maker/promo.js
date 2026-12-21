import {
  A as e,
  C as t,
  O as n,
  S as r,
  T as i,
  _ as a,
  a as o,
  b as s,
  c,
  f as l,
  g as u,
  n as d,
  p as f,
  r as p,
  s as m,
  t as h,
  u as g,
  v as _,
  x as v,
  y,
} from "./RoomEnvironment-UxE1hyBf.js";
import {
  fonts as b,
  renderText as x,
  radiusDefaults as S,
  promoBlockHeight as C,
  themes as w,
  relativeLuminance,
  blockColors as T,
  promoText as E,
  promoLines as D,
} from "./model.js";
var O = 860,
  k = Math.PI * 2;
function A(e, t, n = !0) {
  let i = document.createElement(`canvas`);
  ((i.width = i.height = e), t(i.getContext(`2d`)));
  let a = new m(i);
  return ((a.anisotropy = 8), n && (a.colorSpace = r), a);
}
var j = (e, t, n = 0, r = 0, i = 0) => {
  let a = new _(e, t);
  return (a.position.set(n, r, i), a);
};
function M() {
  let t = new s({
      color: `#ffb92e`,
      metalness: 1,
      roughness: 0.27,
    }),
    n = new a(
      [
        [0.8, 0.1],
        [0.84, 0.14],
        [0.95, 0.14],
        [1, 0.1],
        [1, -0.1],
        [0.95, -0.14],
        [0.84, -0.14],
        [0.8, -0.1],
      ].map(([t, n]) => new e(t, n)),
      64,
    ),
    r = new u();
  r.add(j(n.rotateX(Math.PI / 2), t));
  let i = (e, t, n) => (r) => {
      ((r.fillStyle = e),
        r.fillRect(0, 0, 512, 512),
        (r.filter = `blur(${n}px)`),
        (r.strokeStyle = r.fillStyle = t),
        (r.lineWidth = 12),
        r.beginPath(),
        r.arc(256, 256, 205, 0, k),
        r.stroke(),
        (r.lineWidth = 36),
        (r.lineJoin = r.lineCap = `round`),
        r.beginPath(),
        r.moveTo(130, 155),
        r.lineTo(195, 355),
        r.lineTo(256, 185),
        r.lineTo(317, 355),
        r.lineTo(382, 155),
        r.stroke(),
        (r.lineWidth = 24),
        r.beginPath(),
        r.moveTo(108, 232),
        r.lineTo(404, 232),
        r.stroke());
    },
    o = new s({
      metalness: 1,
      roughness: 0.32,
      map: A(512, i(`#f5a51c`, `#ffd76a`, 1)),
      bumpMap: A(512, i(`#000`, `#fff`, 5), !1),
      bumpScale: 6,
    }),
    c = new g(0.82, 64),
    l = j(c, o, 0, 0, -0.09);
  return ((l.rotation.y = Math.PI), r.add(j(c, o, 0, 0, 0.09), l), r);
}
function N(t) {
  let r = new y({
      color: t,
      metalness: 0.25,
      roughness: 0.28,
      clearcoat: 1,
      clearcoatRoughness: 0.1,
    }),
    d = new s({
      color: `#e8edf0`,
      metalness: 1,
      roughness: 0.22,
    }),
    f = new s({
      color: `#191c20`,
      roughness: 0.4,
    }),
    p = new u(),
    m = new a(
      [
        [0, -0.4],
        [0.86, -0.4],
        [0.97, -0.33],
        [1, -0.2],
        [1, 0.16],
        [0.97, 0.26],
        [0.9, 0.3],
        [0.84, 0.26],
        [0.82, 0.14],
      ].map(([t, n]) => new e(t, n)),
      96,
    );
  p.add(j(m.rotateX(Math.PI / 2), r));
  let h = A(1024, (e) => {
    ((e.fillStyle = `#fbfbf8`),
      e.fillRect(0, 0, 1024, 1024),
      e.translate(512, 512),
      (e.fillStyle = `#1b1e22`),
      (e.textAlign = `center`),
      (e.textBaseline = `middle`),
      (e.font = `800 108px 'Pretendard Variable', sans-serif`));
    for (let t = 0; t < 60; t++)
      (e.save(),
        e.rotate((t / 60) * k),
        e.fillRect(t % 5 ? -2 : -6, -490, t % 5 ? 4 : 12, t % 5 ? 22 : 42),
        e.restore(),
        t % 5 == 0 &&
          e.fillText(
            String(t / 5 || 12),
            Math.sin((t / 60) * k) * 382,
            -Math.cos((t / 60) * k) * 382 + 6,
          ));
  });
  p.add(
    j(
      new g(0.84, 96),
      new s({
        map: h,
        roughness: 0.55,
      }),
      0,
      0,
      0.14,
    ),
  );
  let _ = (e, t, n, r) => {
    let i = j(new o(t, e, 0.03).translate(0, e / 2 - 0.07, 0), f, 0, 0, r);
    ((i.rotation.z = -n), p.add(i));
  };
  (_(0.5, 0.065, (10.15 / 12) * k, 0.18),
    _(0.7, 0.042, 0.15 * k, 0.22),
    p.add(j(new i(0.065, 24, 16), r, 0, 0, 0.24)));
  for (let e of [-1, 1]) {
    let t = new u();
    t.add(j(new i(0.47, 64, 32, 0, k, 0, Math.PI / 2), r));
    let a = j(new n(0.46, 0.035, 16, 64), r);
    ((a.rotation.x = Math.PI / 2),
      t.add(
        a,
        j(new i(0.08, 24, 16), d, 0, 0.49, 0),
        j(new l(0.05, 0.05, 0.3), d, 0, -0.13, 0),
      ),
      t.position.set(e * 0.64, 0.95, -0.05),
      (t.rotation.z = -e * 0.58));
    let o = j(new c(0.075, 0.4, 8, 16), d, e * 0.66, -0.98, -0.05);
    ((o.rotation.z = e * 0.55), p.add(t, o));
  }
  let v = j(new n(0.34, 0.045, 16, 48, Math.PI), d, 0, 1.3, -0.1);
  return (
    p.add(
      v,
      j(new l(0.035, 0.035, 0.42), d, 0, 1.14, 0),
      j(new c(0.075, 0.16, 8, 16).rotateZ(Math.PI / 2), d, 0, 1.36, 0),
    ),
    p
  );
}
var P = [
    [70, 46, 0.08, 1, 0.5],
    [185, 26, 0.55, -1, -0.8],
    [265, 70, 0.3, 1, -0.4],
    [415, 84, 0.93, -1, 0.5],
    [520, 30, 0.42, 1, 1.1],
    [665, 54, 0.16, -1, -0.6],
    [775, 62, 0.62, 1, 0.3],
    [825, 34, 0.9, -1, 0.9],
    [30, 66, 0.7, -1, -0.3],
    [345, 30, 0.72, 1, 0.8],
    [600, 38, 0.78, 1, -1],
    [735, 28, 0.36, -1, 0.2],
    [130, 58, 0.43, 1, -0.6],
    [700, 40, 0.02, -1, 0.7],
    [480, 48, 0.24, 1, 0.4],
    [230, 34, 0.86, -1, 1],
    [590, 62, 0.56, 1, -0.3],
    [805, 48, 0.28, -1, -0.8],
  ],
  F;
function I() {
  if (F !== void 0) return F;
  try {
    let e = new p({
      alpha: !0,
      antialias: !0,
      preserveDrawingBuffer: !0,
    });
    (e.setPixelRatio(1), (e.toneMapping = 4));
    let n = new t();
    n.environment = new d(e).fromScene(new h(), 0.03).texture;
    let r = new f(`#fff`, 2.6);
    (r.position.set(-3, 5, 6), n.add(r));
    let i = M(),
      a = P.map(() => i.clone());
    (n.add(...a),
      (F = {
        gl: e,
        scene: n,
        camera: new v(0, O, 0, -900, -1e3, 1e3),
        coins: a,
      }));
  } catch {
    F = null;
  }
  return F;
}
var L = 900,
  R = new Map();
function z({ gl: e, scene: t, coins: n }, r) {
  let i = R.get(r);
  if (i) return i;
  let a = N(r);
  (a.rotation.set(0.1, -0.2, 0),
    t.add(a),
    n.forEach((e) => {
      e.visible = !1;
    }));
  let o = t.children.find((e) => e instanceof f);
  return (
    (e.toneMapping = 7),
    (t.environmentIntensity = 0.5),
    (o.intensity = 1.5),
    e.setSize(L, L, !1),
    e.render(t, new v(-1.7, 1.7, 1.9, -1.5, -10, 10)),
    (i = document.createElement(`canvas`)),
    (i.width = i.height = L),
    i.getContext(`2d`).drawImage(e.domElement, 0, 0),
    (e.toneMapping = 4),
    (t.environmentIntensity = 1),
    (o.intensity = 2.6),
    t.remove(a),
    a.traverse((e) => {
      e instanceof _ &&
        (e.geometry.dispose(), e.material.map?.dispose(), e.material.dispose());
    }),
    n.forEach((e) => {
      e.visible = !0;
    }),
    R.size > 12 && R.clear(),
    R.set(r, i),
    i
  );
}
function B(e, t, n, r, i, a, o) {
  let s = (n) =>
      x(t, o).map((t) => {
        let r = t.font
          ? `${b[t.font].weight} ${n * b[t.font].scale}px '${b[t.font].family}', 'Pretendard Variable'`
          : `900 ${n}px 'Pretendard Variable', sans-serif`;
        return (
          (e.font = r),
          (e.letterSpacing = t.font ? `0px` : `${-n * 0.045}px`),
          {
            text: t.text,
            font: r,
            color: t.hl ? a : i,
            spacing: e.letterSpacing,
            width: e.measureText(t.text).width,
          }
        );
      }),
    c = (e) => e.reduce((e, t) => e + t.width, 0),
    l = s(n);
  return (
    c(l) > r && (l = s((n * r) / c(l))),
    {
      list: l,
      width: c(l),
    }
  );
}
function V(e, t, n, r) {
  let i = (O - t.width) / 2;
  for (let a of t.list)
    ((e.font = a.font),
      (e.letterSpacing = a.spacing),
      r
        ? e.strokeText(a.text, i, n)
        : ((e.fillStyle = a.color), e.fillText(a.text, i, n)),
      (i += a.width));
}
var H = (e) =>
  [`line1`, `line2`, `pill`, `bottom`, `teacher`].map((t) => E(e, t));
async function U(e) {
  let t = H(e).join(``);
  await Promise.all([
    document.fonts.load(`900 40px 'Pretendard Variable'`, t),
    ...H(e)
      .flatMap((e) => x(e, !0))
      .filter((e) => e.font)
      .map((e) =>
        document.fonts.load(
          `${b[e.font].weight} 40px '${b[e.font].family}'`,
          e.text,
        ),
      ),
  ]);
}
function W(e, t, n) {
  if ((e.save(), !t.grad)) e.fillStyle = w[t.theme].bg;
  else {
    let { dir: r } = t.grad,
      i = (O * n) / (O * O + n * n);
    r === `glow` &&
      (e.translate(O / 2, n / 2), e.scale(O / Math.SQRT2, n / Math.SQRT2));
    let a =
      r === `glow`
        ? e.createRadialGradient(0, 0, 0, 0, 0, 1)
        : r === `down`
          ? e.createLinearGradient(0, 0, 0, n)
          : r === `right`
            ? e.createLinearGradient(0, 0, O, 0)
            : e.createLinearGradient(
                O / 2 - n * i,
                n / 2 - O * i,
                O / 2 + n * i,
                n / 2 + O * i,
              );
    if (
      (T(t).forEach((e, t) => a.addColorStop(t, e)),
      (e.fillStyle = a),
      r === `glow`)
    ) {
      (e.fillRect(-1, -1, 2, 2), e.restore());
      return;
    }
  }
  (e.fillRect(0, 0, O, n), e.restore());
}
var G;
function K(e, t, n) {
  let r = w[t.theme],
    i = C(t),
    a = t.padTop,
    o = t.accent || r.accent,
    s = (e) => t.data[e] !== `off`;
  (e.save(), e.beginPath(), e.rect(0, 0, O, i), e.clip(), W(e, t, i));
  let c = I();
  if ((e.save(), e.translate(0, a), c && s(`clock`))) {
    let s = e.createRadialGradient(430, 720, 120, 430, 720, 430);
    (s.addColorStop(0, o + `66`),
      s.addColorStop(1, o + `00`),
      (e.fillStyle = s),
      e.fillRect(0, -a, O, i));
    let l = z(c, o);
    for (let t = 0; t < 7; t++) {
      let r = Math.sin(k * (9 * n + (t / 6 - 0.5) * 0.22));
      (e.save(),
        (e.globalAlpha = 1 / (t + 1)),
        e.translate(430 + r * 9, 1040),
        e.rotate(r * 0.052),
        e.translate(0, -290),
        e.drawImage(l, -450, -503, L, L),
        e.restore());
    }
    if (t.grad) {
      ((G ??= document.createElement(`canvas`)), (G.width = O), (G.height = i));
      let n = G.getContext(`2d`);
      W(n, t, i);
      let r = n.createLinearGradient(0, a + 640, 0, a + 830);
      (r.addColorStop(0, `#0000`),
        r.addColorStop(1, `#000`),
        (n.globalCompositeOperation = `destination-in`),
        (n.fillStyle = r),
        n.fillRect(0, 0, O, i),
        e.drawImage(G, 0, -a));
    } else {
      let t = e.createLinearGradient(0, 640, 0, 830);
      (t.addColorStop(0, r.bg + `00`),
        t.addColorStop(1, r.bg),
        (e.fillStyle = t),
        e.fillRect(0, 640, O, i - a - 640));
    }
  }
  (e.restore(),
    c &&
      s(`coins`) &&
      (c.coins.forEach((e, t) => {
        let [r, a, o, s, c] = P[t];
        ((e.visible = t < 12 + Math.round((i - 900) / 70)),
          e.position.set(r, -(((o + n) % 1) * (i + 240) - 120), 0),
          e.scale.setScalar(a),
          e.rotation.set(0.5 + c * 0.6, s * k * n + o * 9, c));
      }),
      (c.camera.bottom = -i),
      c.camera.updateProjectionMatrix(),
      c.gl.setSize(O, i, !1),
      c.gl.render(c.scene, c.camera),
      e.drawImage(c.gl.domElement, 0, 0)),
    e.translate(0, a),
    (e.textBaseline = `middle`),
    (e.textAlign = `left`),
    (e.lineJoin = `round`));
  let [l, u, d, , f] = H(t),
    p = B(e, l, 108, 690, o, o, !1),
    m = B(e, u, 124, 640, r.ink, o, !0),
    h = u ? 340 : 400,
    g = l ? 460 : 400,
    _ = l ? h : g,
    v = f.trim()
      ? [B(e, f.trim(), 84, 620, r.ink, o, !1), B(e, `×`, 64, 100, o, o, !1)]
      : null,
    y = (t) => {
      (v && (V(e, v[0], _ - 214, t), (l || u) && V(e, v[1], _ - 116, t)),
        V(e, p, h, t),
        V(e, m, g, t));
    },
    b = r.dark ? r.bg : `#ffffff`;
  ((e.shadowColor = o),
    (e.shadowBlur = 26 + 8 * Math.sin(k * 2 * n)),
    (e.strokeStyle = o),
    (e.lineWidth = 66),
    y(!0),
    (e.shadowColor = `transparent`),
    (e.shadowBlur = 0),
    (e.strokeStyle = b),
    (e.lineWidth = 58),
    y(!0),
    y(!1));
  for (let [t, i, a, s] of [
    [46, 330, 20, 0],
    [100, 256, 12, 0.35],
    [26, 268, 11, 0.7],
    [812, 262, 14, 0.5],
  ]) {
    let c = a * (0.45 + 0.55 * Math.abs(Math.sin(Math.PI * (2 * n + s))));
    ((e.fillStyle = r.dark ? `#ffffff` : o), e.beginPath(), e.moveTo(t, i - c));
    for (let [n, r] of [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ])
      e.quadraticCurveTo(t, i, t + n * c, i + r * c);
    e.fill();
  }
  if (d) {
    const light = relativeLuminance(o) > 0.179;
    let n = B(e, d, 46, 620, light ? `#000000` : `#ffffff`, light ? `#332222` : `#fff2be`, !0),
      r = n.width + 76;
    ((e.shadowColor = `#00000080`),
      (e.shadowBlur = 14),
      (e.shadowOffsetY = 4),
      (e.fillStyle = o),
      e.beginPath(),
      e.roundRect(
        (O - r) / 2,
        549,
        r,
        78,
        Math.min(39, t.radius ?? S.promo.value),
      ),
      e.fill(),
      (e.shadowColor = `transparent`),
      (e.shadowBlur = 0),
      (e.shadowOffsetY = 0),
      V(e, n, 590, !1));
  }
  (D(t).forEach((t, n) => {
    t.trim() && V(e, B(e, t.trim(), 60, 780, r.ink, o, !0), 808 + n * 76, !1);
  }),
    e.restore());
}
export { K as drawPromo, U as loadPromoFonts };
