import {
  React,
  preload,
  plainText,
  promoBlockHeight,
  themes,
  promoText,
} from "./runtime.jsx";
var L = new Map(),
  Rt = (e) =>
    e.type === `title` && e.data.ribbon === `on`
      ? e.accent || themes[e.theme].accent
      : ``,
  zt = (e) => L.get(e) ?? ``;
async function loadRibbon(e) {
  if (L.has(e)) return L.get(e);
  let t = ``;
  try {
    t = (
      await preload(
        async () => {
          let { renderRibbon: e } = await import(`./ribbon-DCzoqDxh.js`);
          return {
            renderRibbon: e,
          };
        },
        ["./ribbon-DCzoqDxh.js", "./RoomEnvironment-UxE1hyBf.js"],
        import.meta.url,
      )
    ).renderRibbon(e);
  } catch {}
  return (L.size > 12 && L.clear(), L.set(e, t), t);
}
var Vt = 2880;
function isAnimated(e) {
  if (e.type === `promo`) return `promo`;
  let t = e.data.image ?? ``,
    n = t.startsWith(`builtin:`);
  if (!t || (e.type === `image` && !n)) return `none`;
  let r = e.data.motion;
  return r === `none` || r === `shake` || r === `float` || r === `pulse`
    ? r
    : n
      ? t === `builtin:clock`
        ? `shake`
        : `float`
      : `none`;
}
function Ut(e, t) {
  let n = Math.sin(2 * Math.PI * t);
  return e === `shake`
    ? {
        r:
          t < 0.75
            ? 9 * Math.sin(2 * Math.PI * 8 * t) * Math.sin((Math.PI * t) / 0.75)
            : 0,
        y: 0,
        s: 1,
      }
    : e === `float`
      ? {
          r: 2.5 * n,
          y: -13 * Math.cos(2 * Math.PI * t),
          s: 1,
        }
      : e === `pulse`
        ? {
            r: 0,
            y: 0,
            s: 1 + 0.06 * Math.sin(4 * Math.PI * t),
          }
        : {
            r: 0,
            y: 0,
            s: 1,
          };
}
function Wt(e, t) {
  if ((t(0), matchMedia(`(prefers-reduced-motion: reduce)`).matches))
    return () => {};
  let n = 0,
    r = 0,
    i = (e) => {
      ((n = requestAnimationFrame(i)),
        e - r < 30 || ((r = e), t((e % Vt) / Vt)));
    },
    a = new IntersectionObserver(([e]) => {
      (cancelAnimationFrame(n),
        e.isIntersecting && (n = requestAnimationFrame(i)));
    });
  return (
    a.observe(e),
    () => {
      (a.disconnect(), cancelAnimationFrame(n));
    }
  );
}
function Promo({ block, live }) {
  let n = React.useRef(null);
  return (
    React.useEffect(() => {
      if (!live) return;
      let r = () => {},
        i = false;
      return (
        preload(
          async () => {
            let { drawPromo: e, loadPromoFonts: t } = await import(
              `./promo.js`
            );
            return {
              drawPromo: e,
              loadPromoFonts: t,
            };
          },
          ["./RoomEnvironment-UxE1hyBf.js", "./preload-helper-DUTjbZNf.js"],
          import.meta.url,
        ).then(async ({ drawPromo: t, loadPromoFonts: a }) => {
          await a(block);
          let o = n.current;
          if (!o || i) return;
          let s = o.getContext(`2d`);
          r = Wt(o, (n) => t(s, block, n));
        }),
        () => {
          ((i = true), r());
        }
      );
    }, [block, live]),
    (
      <canvas
        ref={n}
        width={860}
        height={promoBlockHeight(block)}
        role={`img`}
        aria-label={[`teacher`, `line1`, `line2`, `pill`, `bottom`]
          .map((t) => plainText(promoText(block, t)))
          .join(` `)}
      />
    )
  );
}
function Decoration({ color, bg, dark }) {
  let [r, i] = React.useState(zt(color));
  return (
    React.useEffect(() => {
      let t = false,
        n = setTimeout(
          () =>
            void loadRibbon(color).then((e) => {
              t || i(e);
            }),
          zt(color) ? 0 : 60,
        );
      return () => {
        ((t = true), clearTimeout(n));
      };
    }, [color]),
    (
      <div className={`p-ribbon` + (dark ? `` : ` light`)} aria-hidden={true}>
        {r && <img src={r} alt={``} />}
        <i
          style={{
            background: `linear-gradient(${bg}00, ${bg})`,
          }}
        />
      </div>
    )
  );
}
function MotionImage({ src, motion, live, className }) {
  let i = React.useRef(null);
  return (
    React.useEffect(() => {
      let e = i.current;
      if (!live || motion === `none`) e.style.transform = ``;
      else
        return Wt(e, (n) => {
          let { r, y: i, s: a } = Ut(motion, n);
          e.style.transform = `translateY(${i}px) rotate(${r}deg) scale(${a})`;
        });
    }, [motion, live]),
    (<img ref={i} className={className} src={src} alt={``} data-art={true} />)
  );
}
export { Rt, Vt, Ut, loadRibbon, isAnimated, Promo, Decoration, MotionImage };
