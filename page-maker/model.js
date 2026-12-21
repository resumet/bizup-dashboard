var giftOptions = [
  [`clock`, `시계`],
  [`gift`, `선물`],
  [`phone`, `휴대폰`],
  [`trophy`, `트로피`],
  [`rocket`, `로켓`],
  [`megaphone`, `확성기`],
  [`cap`, `학사모`],
  [`book`, `전자책`],
  [`money`, `수익`],
  [`target`, `과녁`],
  [`find`, `돋보기 이모지`],
  [`g01`, `후킹 책`],
  [`g02`, `기획서`],
  [`g03`, `조회수 영상`],
  [`g04`, `미팅 질문지`],
  [`g05`, `체험권`],
  [`g06`, `캡션 디엠`],
  [`g07`, `캐러셀`],
  [`g08`, `썸네일 폰트`],
  [`g09`, `촬영 체크`],
  [`g10`, `견적표`],
  [`g11`, `미션 달력`],
  [`g12`, `대본 평가`],
  [`g13`, `AUTO AI 패널`],
  [`g14`, `AI 대시보드 로봇`],
  [`g15`, `ADS 노트북`],
  [`g16`, `손과 과녁`],
  [`g17`, `맞잡은 손`],
];
function blendColor(e, t, n) {
  return (
    `#` +
    [1, 3, 5]
      .map((r) =>
        Math.round(parseInt(e.slice(r, r + 2), 16) * (1 - n) + t * n)
          .toString(16)
          .padStart(2, `0`),
      )
      .join(``)
  );
}
var rotatePoint = (e, t, n, r) => {
  let i = (r * Math.PI) / 180;
  return `${(e + n * Math.sin(i)).toFixed(1)} ${(t - n * Math.cos(i)).toFixed(1)}`;
};
function giftImage(e, t) {
  if (/^g\d\d$/.test(e))
    return tintGift(e, t) ?? new URL(`./gifts/${e}.webp`, import.meta.url).href;
  let i = blendColor(t, 255, 0.45),
    a = blendColor(t, 0, 0.45),
    o = blendColor(t, 0, 0.72),
    s = `<defs>
<linearGradient id="m" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${i}"/><stop offset=".45" stop-color="${t}"/><stop offset="1" stop-color="${a}"/></linearGradient>
<linearGradient id="s" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".5" stop-color="#cfc9cb"/><stop offset="1" stop-color="#8d8589"/></linearGradient>
<linearGradient id="d" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${o}"/></linearGradient>
<linearGradient id="o" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff0b3"/><stop offset=".45" stop-color="#ffc233"/><stop offset="1" stop-color="#b06d06"/></linearGradient>
<linearGradient id="w" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#c98510"/><stop offset=".3" stop-color="#ffd766"/><stop offset="1" stop-color="#8f5503"/></linearGradient>
<radialGradient id="b" cx=".33" cy=".28" r=".8"><stop offset="0" stop-color="${i}"/><stop offset=".5" stop-color="${t}"/><stop offset="1" stop-color="${a}"/></radialGradient>
<radialGradient id="f" cx=".4" cy=".35" r=".75"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#e9e0de"/></radialGradient>
<radialGradient id="g"><stop offset="0" stop-color="#fffbe6"/><stop offset=".4" stop-color="#ffd98a" stop-opacity=".8"/><stop offset="1" stop-color="#ffd98a" stop-opacity="0"/></radialGradient></defs>`,
    c = (e, t, n) => `<circle cx="${e}" cy="${t}" r="${n}" fill="url(#b)"/>`,
    l = (e, t, n, r) =>
      `<g transform="translate(${e} ${t}) rotate(${r})"><ellipse cx="3" cy="4" rx="${n}" ry="${n * 0.72}" fill="${a}"/><ellipse rx="${n}" ry="${n * 0.72}" fill="url(#m)"/><ellipse rx="${n * 0.62}" ry="${n * 0.42}" fill="none" stroke="${i}" stroke-width="2.5"/></g>`,
    u = (e, t, n, r) =>
      `<path transform="translate(${e} ${t}) rotate(${r}) scale(${n})" d="M0 16C-22 2-20-16-9-16c5 0 8 4 9 7 1-3 4-7 9-7 11 0 13 18-9 32z" fill="url(#b)"/>`,
    d;
  if (e === `clock`) {
    let e = Array.from(
      {
        length: 12,
      },
      (e, t) =>
        `<path d="M${rotatePoint(200, 205, 66, t * 30)}L${rotatePoint(200, 205, t % 3 ? 73 : 78, t * 30)}" stroke="#352426" stroke-width="${t % 3 ? 3 : 7}"/>`,
    ).join(``);
    d = `${c(72, 120, 13)}${l(52, 190, 25, -20)}${c(88, 262, 21)}${l(120, 312, 22, 15)}${l(335, 118, 23, 25)}${c(346, 196, 22)}${l(322, 268, 27, -15)}${c(278, 318, 13)}${c(104, 72, 9)}${c(300, 70, 8)}
<path d="M138 276l-20 34M262 276l20 34" stroke="url(#s)" stroke-width="15" stroke-linecap="round"/>
<path d="M172 92c0-38 56-38 56 0" fill="none" stroke="url(#s)" stroke-width="9"/><rect x="193" y="84" width="14" height="30" fill="url(#s)"/>
<g transform="rotate(-32 148 112)"><path d="M108 118a40 34 0 0 1 80 0z" fill="url(#m)"/></g><g transform="rotate(32 252 112)"><path d="M212 118a40 34 0 0 1 80 0z" fill="url(#m)"/></g>
<circle cx="205" cy="211" r="104" fill="${o}" opacity=".35"/><circle cx="200" cy="205" r="104" fill="url(#m)"/><circle cx="200" cy="205" r="91" fill="${a}"/><circle cx="200" cy="205" r="86" fill="url(#f)"/>${e}
<path d="M200 205L${rotatePoint(200, 205, 44, 305)}" stroke="#241719" stroke-width="9" stroke-linecap="round"/><path d="M200 205L${rotatePoint(200, 205, 62, 55)}" stroke="#241719" stroke-width="6" stroke-linecap="round"/><circle cx="200" cy="205" r="9" fill="${t}"/>`;
  } else if (e === `gift`)
    d = `<circle cx="200" cy="180" r="165" fill="url(#g)" opacity=".45"/>
<ellipse cx="200" cy="336" rx="125" ry="15" fill="${o}" opacity=".6"/>
<path d="M92 190h216v128a14 14 0 0 1-14 14H106a14 14 0 0 1-14-14z" fill="url(#m)"/><rect x="178" y="190" width="44" height="142" fill="url(#s)"/><rect x="92" y="188" width="216" height="20" fill="${o}" opacity=".4"/>
<g transform="rotate(-5 200 160)"><rect x="78" y="142" width="244" height="48" rx="9" fill="url(#m)"/><rect x="177" y="142" width="46" height="48" fill="url(#s)"/>
<path d="M200 142c-28-64-98-66-92-26 3 22 48 28 92 26zM200 142c28-64 98-66 92-26-3 22-48 28-92 26z" fill="url(#s)"/><path d="M188 134c-22-34-58-36-58-18 0 12 30 18 58 18zM212 134c22-34 58-36 58-18 0 12-30 18-58 18z" fill="${a}"/><rect x="183" y="120" width="34" height="30" rx="9" fill="url(#s)"/></g>
${c(62, 130, 10)}${c(338, 112, 13)}${c(345, 240, 8)}${c(60, 252, 12)}<path d="M96 46l5 13 13 5-13 5-5 13-5-13-13-5 13-5zM306 36l4 10 10 4-10 4-4 10-4-10-10-4 10-4z" fill="#fff1c4"/>`;
  else if (e === `trophy`)
    d = `${c(70, 110, 12)}${c(336, 92, 15)}${l(62, 250, 24, -18)}${l(340, 226, 22, 20)}${c(92, 320, 9)}${c(318, 312, 11)}
<ellipse cx="200" cy="342" rx="96" ry="12" fill="${o}" opacity=".35"/>
<path d="M134 104c-62-16-62 78 18 92M266 104c62-16 62 78-18 92" fill="none" stroke="url(#o)" stroke-width="17" stroke-linecap="round"/>
<path d="M184 226h32l9 52h-50z" fill="url(#w)"/><path d="M122 78h156v60c0 60-32 100-78 100s-78-40-78-100z" fill="url(#o)"/>
<path d="M140 92c0 60 8 102 34 126-34-18-44-66-42-126z" fill="#fff" opacity=".55"/><ellipse cx="200" cy="78" rx="78" ry="16" fill="#ffe08a"/><ellipse cx="200" cy="80" rx="66" ry="11" fill="#8f5503"/>
<path d="M200 116l13 27 30 4-22 21 6 30-27-15-27 15 6-30-22-21 30-4z" fill="url(#m)"/>
<rect x="156" y="270" width="88" height="22" rx="7" fill="url(#o)"/><rect x="134" y="288" width="132" height="48" rx="10" fill="url(#m)"/><rect x="164" y="303" width="72" height="18" rx="5" fill="url(#o)"/>`;
  else if (e === `rocket`)
    d = `${c(82, 118, 14)}${c(322, 284, 16)}${l(90, 214, 22, -20)}${l(292, 330, 20, 15)}${c(150, 62, 9)}${c(352, 206, 9)}
<g transform="rotate(38 200 190)"><path d="M168 262h64c6 42-14 74-32 98-18-24-38-56-32-98z" fill="url(#o)"/><path d="M184 262h32c2 24-7 42-16 56-9-14-18-32-16-56z" fill="#fff7d6"/>
<path d="M152 178c-42 20-54 58-48 100l58-30zM248 178c42 20 54 58 48 100l-58-30z" fill="url(#m)"/><rect x="166" y="250" width="68" height="20" rx="7" fill="${o}"/>
<path d="M200 30c52 46 64 130 46 226h-92c-18-96-6-180 46-226z" fill="url(#s)"/><path d="M200 30c27 24 43 56 50 92H150c7-36 23-68 50-92z" fill="url(#m)"/>
<path d="M172 80c-18 46-20 110-10 166-16-60-14-120 10-166z" fill="#fff" opacity=".75"/><circle cx="200" cy="166" r="31" fill="${a}"/><circle cx="200" cy="166" r="22" fill="url(#b)"/><ellipse cx="192" cy="157" rx="8" ry="5" fill="#fff" opacity=".75"/>
<path d="M194 214h12v54a6 6 0 0 1-12 0z" fill="url(#m)"/></g>`;
  else if (e === `megaphone`)
    d = `${c(80, 92, 13)}${l(72, 300, 24, -15)}${c(268, 330, 14)}${c(172, 60, 9)}${u(330, 318, 1.1, 14)}
<g transform="rotate(-14 200 200)"><path d="M124 220h40l16 84a13 13 0 0 1-13 15h-20a14 14 0 0 1-14-11z" fill="url(#d)"/>
<rect x="72" y="150" width="84" height="84" rx="24" fill="url(#s)"/><path d="M138 150L292 78v228L138 234z" fill="url(#m)"/><path d="M146 160L284 96v34L146 180z" fill="#fff" opacity=".28"/>
<ellipse cx="292" cy="192" rx="34" ry="115" fill="url(#s)"/><ellipse cx="295" cy="192" rx="26" ry="100" fill="url(#d)"/><ellipse cx="290" cy="192" rx="12" ry="34" fill="url(#b)"/>
<path d="M344 150c14 26 14 58 0 84M368 126c24 42 24 90 0 132" fill="none" stroke="url(#o)" stroke-width="11" stroke-linecap="round"/></g>`;
  else if (e === `cap`)
    d = `${c(76, 88, 13)}${c(330, 84, 11)}${l(62, 254, 23, -18)}${c(346, 322, 12)}${c(268, 50, 8)}
<g transform="rotate(-7 200 310)"><rect x="104" y="292" width="188" height="42" rx="21" fill="url(#s)"/><ellipse cx="288" cy="313" rx="11" ry="21" fill="#a69da1"/><ellipse cx="288" cy="313" rx="5" ry="11" fill="#e9e0de"/><rect x="180" y="288" width="26" height="50" rx="5" fill="url(#m)"/></g>
<path d="M110 176v70c0 40 180 40 180 0v-70z" fill="url(#d)"/><path d="M126 190v58c0 12 20 20 44 24v-72z" fill="#fff" opacity=".12"/>
<path d="M40 148l160 74 160-74v15l-160 75L40 163z" fill="${o}"/><path d="M200 74l160 74-160 74L40 148z" fill="url(#m)"/><path d="M200 84l138 64-24 11L190 92z" fill="#fff" opacity=".18"/>
<path d="M200 148l122 26v62" fill="none" stroke="url(#o)" stroke-width="8" stroke-linejoin="round"/><path d="M312 232h20l7 56h-34z" fill="#f2b020"/><circle cx="322" cy="234" r="11" fill="#ffe08a"/><ellipse cx="200" cy="147" rx="15" ry="8" fill="#ffd45c"/>`;
  else if (e === `book`)
    d = `${c(62, 118, 13)}${l(340, 108, 23, 22)}${c(350, 232, 14)}${l(60, 284, 24, -18)}${c(326, 326, 9)}${c(92, 54, 8)}
<g transform="rotate(-8 200 190)"><rect x="112" y="50" width="200" height="284" rx="16" fill="${o}"/><rect x="110" y="58" width="194" height="268" rx="8" fill="#f4eeee"/><path d="M296 64v256M290 64v256M284 64v256" stroke="#c9bfc1" stroke-width="2"/>
<rect x="92" y="42" width="190" height="282" rx="16" fill="url(#m)"/><path d="M108 42h14v282h-14a16 16 0 0 1-16-16V58a16 16 0 0 1 16-16z" fill="${o}" opacity=".45"/><path d="M128 42h66L128 200z" fill="#fff" opacity=".14"/>
<rect x="146" y="92" width="112" height="14" rx="7" fill="#fff"/><rect x="146" y="118" width="78" height="10" rx="5" fill="#fff" opacity=".65"/>
<circle cx="202" cy="208" r="42" fill="url(#f)"/><path d="M202 184v38M185 207l17 17 17-17" fill="none" stroke="${t}" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>
<rect x="160" y="276" width="84" height="10" rx="5" fill="#fff" opacity=".55"/><path d="M238 34h28v62l-14-13-14 13z" fill="url(#o)"/></g>`;
  else if (e === `money`) {
    let e = (e, t, n) =>
      Array.from(
        {
          length: n,
        },
        (n, r) => {
          let i = t - r * 22;
          return `<path d="M${e - 46} ${i}v16a46 17 0 0 0 92 0v-16z" fill="url(#w)"/><ellipse cx="${e}" cy="${i}" rx="46" ry="17" fill="url(#o)"/><ellipse cx="${e}" cy="${i}" rx="32" ry="10.5" fill="none" stroke="#a86a08" stroke-width="2.5"/>`;
        },
      ).join(``);
    d = `${c(70, 96, 14)}${c(344, 220, 11)}${c(50, 208, 9)}${u(344, 300, 1, 12)}${c(190, 46, 8)}
<ellipse cx="200" cy="338" rx="150" ry="15" fill="${o}" opacity=".3"/>${e(104, 308, 3)}${e(200, 308, 5)}${e(296, 308, 7)}
<path d="M62 214L148 136l42 34 78-82-22-20 86-20-14 86-22-21-104 108-42-35-68 62z" fill="${o}" opacity=".35" transform="translate(5 7)"/><path d="M62 214L148 136l42 34 78-82-22-20 86-20-14 86-22-21-104 108-42-35-68 62z" fill="url(#m)" stroke="${i}" stroke-width="2" stroke-linejoin="round"/>`;
  } else if (e === `find`) {
    let e = (e, t, n, r) =>
      `<path d="M${e + n} ${t}l22 12V380h-22z" fill="#8f9aa0"/><rect x="${e}" y="${t}" width="${n}" height="${380 - t}" fill="url(#f)"/><path d="M${e} ${t}h${n}l22 12h-${n}z" fill="#c8d0d4"/>${Array.from(
        {
          length: r,
        },
        (r, i) =>
          `<path d="M${e + 9} ${t + 24 + i * 19}h${n - 18}" stroke="#7c8990" stroke-width="9" stroke-dasharray="${(n - 18 - 12) / 3} 6"/>`,
      ).join(``)}`;
    d = `${e(122, 300, 50, 4)}${e(246, 284, 44, 5)}${e(176, 246, 62, 7)}
<circle cx="200" cy="122" r="112" fill="url(#o)"/><ellipse cx="160" cy="60" rx="46" ry="26" fill="#fff" opacity=".35" transform="rotate(-28 160 60)"/>
<path d="M138 106l26 14-27 13" fill="none" stroke="#2b1a12" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M150 164c16 24 48 26 66 6-20 4-46 2-66-6z" fill="#8e1a1a" stroke="#5c0f0f" stroke-width="4" stroke-linejoin="round"/>
<path d="M276 184l34 44" stroke="#2f2a55" stroke-width="27" stroke-linecap="round"/><path d="M274 182l33 43" stroke="#6a60a8" stroke-width="18" stroke-linecap="round"/>
<circle cx="232" cy="130" r="57" fill="#fff" opacity=".28"/><ellipse cx="224" cy="124" rx="17" ry="25" fill="#2b1a12"/><ellipse cx="218" cy="114" rx="6" ry="8" fill="#fff"/>
<circle cx="232" cy="130" r="59" fill="none" stroke="#3b3468" stroke-width="17"/><circle cx="231" cy="128" r="59" fill="none" stroke="#6a60a8" stroke-width="12"/><path d="M190 104a50 50 0 0 1 34-24" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".75"/>`;
  } else
    d =
      e === `target`
        ? `${c(58, 100, 13)}${l(340, 300, 24, 18)}${c(352, 216, 11)}${l(56, 306, 21, -18)}${c(150, 46, 8)}
<path d="M120 300l-26 46M248 300l26 46" stroke="url(#s)" stroke-width="16" stroke-linecap="round"/><circle cx="193" cy="210" r="128" fill="${o}"/><circle cx="184" cy="202" r="128" fill="url(#m)"/><circle cx="184" cy="202" r="101" fill="url(#f)"/><circle cx="184" cy="202" r="74" fill="url(#m)"/><circle cx="184" cy="202" r="47" fill="url(#f)"/><circle cx="184" cy="202" r="21" fill="url(#m)"/>
<path d="M192 212L316 92" stroke="${o}" stroke-width="12" opacity=".3" stroke-linecap="round"/><path d="M184 202L318 68" stroke="url(#o)" stroke-width="11" stroke-linecap="round"/><path d="M296 90l2-42 42-40 6 38 38 6-40 42z" fill="url(#m)" stroke="${i}" stroke-width="2" stroke-linejoin="round"/><path d="M296 90l50-44" stroke="${a}" stroke-width="4"/>`
        : `${u(84, 120, 1.5, -20)}${u(58, 232, 1.1, 12)}${u(98, 300, 1.7, -12)}${u(326, 310, 1.4, 16)}${c(120, 62, 11)}${c(40, 158, 8)}${c(350, 238, 12)}
<path d="M270 252l42-58-18-12 62-48v78l-19-11-45 66z" fill="url(#m)" stroke="${i}" stroke-width="2"/>
<g transform="rotate(8 200 200)"><rect x="128" y="50" width="152" height="304" rx="27" fill="${o}"/><rect x="120" y="46" width="152" height="304" rx="27" fill="url(#s)"/><rect x="125" y="51" width="142" height="294" rx="23" fill="#120a0e"/><rect x="132" y="58" width="128" height="280" rx="17" fill="url(#d)"/><path d="M132 75a17 17 0 0 1 17-17h94L132 250z" fill="#fff" opacity=".09"/><rect x="174" y="66" width="44" height="11" rx="6" fill="#120a0e"/>
<circle cx="196" cy="192" r="43" fill="url(#b)"/><path d="M183 170v44l38-22z" fill="#fff"/><rect x="148" y="286" width="62" height="8" rx="4" fill="#fff" opacity=".8"/><rect x="148" y="303" width="90" height="7" rx="3.5" fill="#fff" opacity=".4"/></g>
<g transform="rotate(-10 92 180)"><rect x="66" y="150" width="62" height="44" rx="13" fill="url(#m)"/><path d="M82 190l-4 18 20-16z" fill="${a}"/><circle cx="84" cy="172" r="4" fill="#fff"/><circle cx="97" cy="172" r="4" fill="#fff"/><circle cx="110" cy="172" r="4" fill="#fff"/></g>`;
  return (
    `data:image/svg+xml;charset=utf-8,` +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="380" viewBox="0 0 400 380">${s}${d}</svg>`,
    )
  );
}
var fonts = {
    bagel: {
      family: `Bagel Fat One`,
      label: `Bagel`,
      open: `{`,
      weight: 400,
      scale: 1,
    },
    brush: {
      family: `Nanum Brush Script`,
      label: `붓글씨`,
      open: `{붓:`,
      weight: 400,
      scale: 1.25,
    },
    blackhan: {
      family: `Black Han Sans`,
      label: `블랙한`,
      open: `{검:`,
      weight: 400,
      scale: 1,
    },
    hahmlet: {
      family: `Hahmlet Variable`,
      label: `함렛`,
      open: `{함:`,
      weight: 900,
      scale: 1,
    },
  },
  fontKeys = Object.keys(fonts);
function parseText(e, t = !0) {
  let n = [],
    r = 0;
  for (let i of e.split(`
`)) {
    r &&
      n.push({
        c: `
`,
        hl: !1,
        font: ``,
        at: r - 1,
      });
    let e = t ? i.split(`*`).length - 1 : 0;
    e -= e % 2;
    let s = !1,
      c = ``;
    for (let t = 0; t < i.length; t++) {
      let l = i[t];
      l === `*` && e > 0
        ? ((s = !s), e--)
        : l === `{` && !c && i.includes(`}`, t)
          ? ((c =
              fontKeys.find(
                (e) => e !== `bagel` && i.startsWith(fonts[e].open, t),
              ) ?? `bagel`),
            (t += fonts[c].open.length - 1))
          : l === `}` && c
            ? (c = ``)
            : n.push({
                c: l,
                hl: s,
                font: c,
                at: r + t,
              });
    }
    r += i.length + 1;
  }
  return n;
}
var plainText = (e) =>
  parseText(e)
    .map((e) => e.c)
    .join(``);
function renderText(e, t) {
  let n = [];
  for (let { c: r, hl: i, font: a } of parseText(e, t)) {
    let e = n.at(-1);
    e && e.hl === i && e.font === a
      ? (e.text += r)
      : n.push({
          text: r,
          hl: i,
          font: a,
        });
  }
  return n;
}
function formatText(e, t, n, r, i) {
  let o = parseText(e, i),
    c = new Set(
      o.filter(
        (e) =>
          e.c !==
            `
` &&
          (t === n || (e.at >= t && e.at < n)),
      ),
    ),
    l = ![...c].every((e) => (r === `hl` ? e.hl : e.font === r)),
    u = ``,
    d = -1,
    f = 0,
    p = {
      hl: !1,
      font: ``,
    },
    m = (e) => {
      (p.font && p.font !== e.font && (u += `}`),
        p.hl !== e.hl && (u += `*`),
        e.font && p.font !== e.font && (u += fonts[e.font].open),
        (p = e));
    };
  for (let e of o) {
    let t = c.has(e);
    (m({
      hl: t && r === `hl` ? l : e.hl,
      font: t && r !== `hl` ? (l ? r : ``) : e.font,
    }),
      t && d < 0 && (d = u.length),
      (u += e.c),
      t && (f = u.length));
  }
  return (
    m({
      hl: !1,
      font: ``,
    }),
    {
      text: u,
      start: Math.max(0, d),
      end: f,
    }
  );
}
var wideSize = {
    w: 1280,
    h: 720,
    shown: 860,
  },
  tallSize = {
    w: 1080,
    h: 1920,
    shown: 420,
  },
  stripSize = {
    w: 768,
    h: 160,
    shown: 860,
  },
  ogSize = {
    w: 1280,
    h: 640,
    shown: 860,
  },
  stripScale = 3840 / stripSize.w,
  coverSizes = {
    wide: wideSize,
    strip: stripSize,
    tall: tallSize,
    og: ogSize,
  },
  coverLabels = {
    wide: `가로`,
    strip: `띠배너`,
    tall: `세로`,
    og: `OG`,
  },
  coverOptions = {
    wide: `가로 16:9`,
    strip: `띠배너 3840×800`,
    tall: `세로 9:16`,
    og: `OG 2:1 (1200×600)`,
  },
  coverBounds = {
    wide: [0, wideSize.w],
    strip: [154, 400],
    tall: [0, tallSize.w],
    og: [0, ogSize.w],
  },
  sidePrefixes = {
    wide: ``,
    strip: `b`,
    tall: `v`,
    og: `o`,
  },
  sideKey = (e, t) =>
    sidePrefixes[t] ? sidePrefixes[t] + e[0].toUpperCase() + e.slice(1) : e,
  fieldSide = (e) =>
    /^v[A-Z]/.test(e)
      ? `tall`
      : /^o[A-Z]/.test(e)
        ? `og`
        : /^b[A-Z]/.test(e)
          ? `strip`
          : `wide`,
  visibleSides = (e) => [
    `wide`,
    ...(e.data.strip === `off` ? [] : [`strip`]),
    ...(e.data.vertical === `off` ? [] : [`tall`]),
    ...(e.data.og === `off` ? [] : [`og`]),
  ];
function coverVariants(e) {
  let t = e.data.audience === `both` ? [!1, !0] : [e.data.audience === `paid`],
    n = visibleSides(e);
  return n.flatMap((r) =>
    t
      .filter((i) => !(r === `og` && i))
      .map((i) => ({
        side: r,
        paid: i,
        name:
          (t.length > 1 ? (i ? `-유료` : `-무료`) : ``) +
          (n.length > 1 || hasMobile(e) ? `-` + coverLabels[r] : ``),
        label: [t.length > 1 ? (i ? `유료` : `무료`) : ``, coverOptions[r]]
          .filter(Boolean)
          .join(` `),
      })),
  );
}
var mobileScale = 3840 / wideSize.w,
  hasMobile = (e) => e.data.mobile !== `off`;
function coverOutputs(e) {
  let t = coverVariants(e).map((e, t) => ({
    ...e,
    index: t,
    mobile: !1,
  }));
  if (!hasMobile(e)) return t;
  let n = t.filter((e) => e.side === `wide`);
  return [
    ...n,
    ...n.map((e) => ({
      ...e,
      mobile: !0,
      name: e.name.replace(`-가로`, `-모바일`),
      label: e.label.replace(`가로 16:9`, `모바일 3840×2160`),
    })),
    ...t.filter((e) => e.side !== `wide`),
  ];
}
var darkPalette = (e, t, n, r, i, a = r) => ({
    name: e,
    dark: !0,
    top: t,
    bottom: n,
    accent: r,
    label: i,
    ink: `#ffffff`,
    prop: a,
  }),
  lightPalette = (e, t, n, r, i) => ({
    name: e,
    dark: !1,
    top: t,
    bottom: n,
    accent: r,
    label: r,
    ink: i,
    prop: r,
  }),
  coverThemes = {
    red: darkPalette(
      `레드`,
      `#650305`,
      `#060000`,
      `#d3221a`,
      `#ec6f66`,
      `#c4161c`,
    ),
    orange: darkPalette(`오렌지`, `#6e2500`, `#0a0300`, `#d94e08`, `#ff9a5c`),
    gold: darkPalette(
      `블랙골드`,
      `#3b2b08`,
      `#050300`,
      `#9a6c06`,
      `#f5c650`,
      `#d99a12`,
    ),
    green: darkPalette(`그린`, `#044a30`, `#000a05`, `#0a8449`, `#5fdc9f`),
    teal: darkPalette(`청록`, `#05474f`, `#00090b`, `#0b808c`, `#63d6e0`),
    blue: darkPalette(`블루`, `#08286f`, `#010410`, `#2160e6`, `#83abff`),
    purple: darkPalette(`퍼플`, `#36117c`, `#06010f`, `#7a35ea`, `#bd9bff`),
    pink: darkPalette(`핑크`, `#6c0b3d`, `#0c0007`, `#d7246f`, `#ff8fbd`),
    mono: darkPalette(
      `블랙`,
      `#33363d`,
      `#050506`,
      `#565c68`,
      `#c3c9d4`,
      `#9aa1ae`,
    ),
    white: lightPalette(`화이트`, `#ffffff`, `#f3ebe6`, `#d3221a`, `#1b1414`),
    sky: lightPalette(`스카이`, `#f4f9ff`, `#c9deff`, `#1559e0`, `#0e1a30`),
    lilac: lightPalette(`라일락`, `#fbf8ff`, `#dccfff`, `#6a11d8`, `#1c1230`),
    emerald: darkPalette(
      `에메랄드`,
      `#03403a`,
      `#000f0d`,
      `#0b7a65`,
      `#5ee6cf`,
      `#14a386`,
    ),
    forest: darkPalette(`포레스트`, `#1f4410`, `#030801`, `#4a9a1c`, `#b5f07a`),
    navy: darkPalette(
      `네이비`,
      `#0c1f45`,
      `#02050d`,
      `#1e4fb8`,
      `#ffd25c`,
      `#2f63d6`,
    ),
    wine: darkPalette(`와인`, `#4f0a24`, `#080003`, `#a3144a`, `#ff8fb0`),
    brown: darkPalette(`브라운`, `#4a2a12`, `#0a0502`, `#b06424`, `#ffc27a`),
    mustard: darkPalette(
      `머스터드`,
      `#5a4300`,
      `#0a0700`,
      `#c99400`,
      `#ffe066`,
      `#e0a800`,
    ),
    mint: lightPalette(`민트`, `#f2fffb`, `#bdeedd`, `#0b7a65`, `#0c2420`),
    cream: lightPalette(`크림`, `#fffaf0`, `#f1dfba`, `#c25b12`, `#2a1a0c`),
    peach: lightPalette(`피치`, `#fff6f2`, `#ffd2c2`, `#e0482a`, `#2b1510`),
  },
  coverTheme = (e) =>
    Object.hasOwn(coverThemes, e.data.bg)
      ? coverThemes[e.data.bg]
      : coverThemes.red,
  coverColors = (e) => {
    let t = coverTheme(e);
    return {
      ...t,
      accent: e.accent || t.accent,
      prop: e.accent || t.prop,
    };
  },
  propTypes = {
    coins: {
      name: `동전 더미`,
      wide: [70, 66, 58],
      tall: [50, 66, 124],
    },
    arrows: {
      name: `상승 화살표`,
      wide: [76, 45, 44],
      tall: [50, 61, 100],
    },
    trend: {
      name: `상승 그래프`,
      wide: [62, 42, 42],
      tall: [50, 57, 112],
    },
    bars: {
      name: `막대그래프`,
      wide: [62, 58, 40],
      tall: [54, 60, 108],
    },
    bills: {
      name: `지폐 뭉치`,
      wide: [58, 78, 32],
      tall: [17, 72, 56],
    },
    phone: {
      name: `휴대폰`,
      wide: [60, 52, 40],
      tall: [16, 60, 72],
    },
    play: {
      name: `재생 버튼`,
      wide: [58, 38, 22],
      tall: [83, 54, 40],
    },
    heart: {
      name: `하트`,
      wide: [93, 24, 15],
      tall: [86, 52, 26],
    },
    rocket: {
      name: `로켓`,
      wide: [61, 42, 34],
      tall: [81, 56, 60],
    },
    target: {
      name: `과녁`,
      wide: [60, 48, 32],
      tall: [18, 58, 56],
    },
    trophy: {
      name: `트로피`,
      wide: [61, 52, 34],
      tall: [17, 60, 54],
    },
    bulb: {
      name: `전구`,
      wide: [61, 42, 34],
      tall: [83, 56, 56],
    },
    bottles: {
      name: `생수병 묶음`,
      wide: [60, 68, 34],
      tall: [22, 66, 56],
    },
    tissue: {
      name: `휴지 묶음`,
      wide: [88, 70, 30],
      tall: [80, 66, 52],
    },
    rays: {
      name: `빛줄기`,
      wide: [50, 50, 100],
      tall: [50, 50, 100],
      flat: !0,
    },
    grid: {
      name: `격자`,
      wide: [50, 50, 100],
      tall: [50, 50, 100],
      flat: !0,
    },
    dust: {
      name: `빛 입자`,
      wide: [50, 50, 100],
      tall: [50, 50, 100],
      flat: !0,
    },
  },
  propKeys = {
    wide: [`x`, `y`, `size`],
    og: [`ox`, `oy`, `osize`],
    strip: [`bx`, `by`, `bsize`],
    tall: [`vx`, `vy`, `vsize`],
  },
  propDefaults = (e, t) => {
    if (t === `og`) return propTypes[e].wide;
    if (t !== `strip`) return propTypes[e][t];
    let [n, r, i] = propTypes[e].wide;
    return [Math.round(69 + (n - 76) * 0.72), r, Math.round(i * 1.05)];
  },
  propLayout = (e, t) => {
    let n = propDefaults(e.kind, t);
    return propKeys[t].map((t, r) => (e[t] ? +e[t] || 0 : n[r]));
  },
  newProp = (e) => ({
    kind: e,
  }),
  coverProps = (e) =>
    (e.data.props ?? []).filter((e) => Object.hasOwn(propTypes, e.kind));
function propTransform(e, t, n, r) {
  let { w: i, h: a } = coverSizes[r],
    o = r === `tall`,
    s = r === `strip`,
    c = o ? 540 : s ? 430 : e === `rays` ? 1010 : 900,
    l = o ? 1120 : s ? 80 : e === `rays` ? 330 : 300,
    u = `<defs><radialGradient id="r" gradientUnits="userSpaceOnUse" cx="${c}" cy="${l}" r="${o ? 1150 : s ? 400 : 800}"><stop stop-color="${t}"/><stop offset="1" stop-color="${t}" stop-opacity="0"/></radialGradient></defs>`;
  if (e === `rays`)
    u += `<path d="${Array.from(
      {
        length: 40,
      },
      (e, t) => {
        let n = (t / 40) * Math.PI * 2 + (t % 3) * 0.05,
          r = 0.014 + ((t * 31) % 5) * 0.006,
          i = (e) =>
            `${(c + 1700 * Math.cos(e)).toFixed(1)} ${(l + 1700 * Math.sin(e)).toFixed(1)}`;
        return `M${c} ${l}L${i(n - r)}L${i(n + r)}Z`;
      },
    ).join(``)}" fill="url(#r)"/>`;
  else if (e === `grid`) {
    let e = o ? 54 : s ? 16 : 40,
      t =
        Array.from(
          {
            length: Math.ceil(i / e) + 1,
          },
          (t, n) => `M${n * e} 0V${a}`,
        ).join(``) +
        Array.from(
          {
            length: Math.ceil(a / e) + 1,
          },
          (t, n) => `M0 ${n * e}H${i}`,
        ).join(``);
    u += `<path d="${t}" stroke="url(#r)" stroke-width="${s ? 0.8 : 1.5}" fill="none"/>`;
  } else
    u =
      `<defs><radialGradient id="r"><stop stop-color="${n}"/><stop offset=".25" stop-color="${t}" stop-opacity=".8"/><stop offset="1" stop-color="${t}" stop-opacity="0"/></radialGradient></defs>` +
      Array.from(
        {
          length: o ? 110 : s ? 45 : 70,
        },
        (e, t) => {
          let n =
            (3 + ((t * 37) % 11) * (t % 9 ? 1 : 2.4)) * (o ? 1.4 : s ? 0.4 : 1);
          return `<circle cx="${(t * 487) % i}" cy="${(t * 263 + t * t * 7) % a}" r="${n.toFixed(1)}" fill="url(#r)" opacity="${(0.35 + ((t * 13) % 7) / 10).toFixed(2)}"/>`;
        },
      ).join(``);
  return (
    `data:image/svg+xml;charset=utf-8,` +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${i}" height="${a}" viewBox="0 0 ${i} ${a}">${u}</svg>`,
    )
  );
}
var propCache = new Map(),
  propKey = (e, t, n, r) => [e, t, ...(propTypes[e].flat ? [n, r] : [])].join(),
  cachedProp = (e, t, n, r = `wide`) =>
    propCache.get(propKey(e, t, n, r)) ?? ``;

const pendingProps = new Map();

// Several cover sizes can request the same WebGL render before it completes.
async function loadProp(kind, color, ink, side = "wide") {
  const key = propKey(kind, color, ink, side);
  if (propCache.has(key)) return propCache.get(key);
  if (pendingProps.has(key)) return pendingProps.get(key);

  const render = async () => {
    if (propTypes[kind].flat) return propTransform(kind, color, ink, side);
    const { renderProp } = await import("./props3d-Dl2s72rU.js");
    return renderProp(kind, color);
  };
  const job = render()
    .then((image) => {
      if (propCache.size >= 60) propCache.delete(propCache.keys().next().value);
      propCache.set(key, image);
      return image;
    })
    .catch((error) => {
      console.warn(error);
      return "";
    })
    .finally(() => pendingProps.delete(key));
  pendingProps.set(key, job);
  return job;
}
var themes = {
    blush: {
      name: `연분홍`,
      dark: !1,
      bg: `#ffe6e2`,
      bgTop: `#fff4f1`,
      ink: `#1f1515`,
      sub: `#80605d`,
      accent: `#e3202b`,
      hl: `#e3202b`,
      alt: `#6a11d8`,
      line: `#f0aaa7`,
    },
    crimson: {
      name: `딥레드`,
      dark: !0,
      bg: `#93161d`,
      bgTop: `#93161d`,
      ink: `#ffffff`,
      sub: `#f3cfcf`,
      accent: `#e3202b`,
      hl: `#ffca55`,
      alt: `#6a11d8`,
      line: `#e3202b`,
    },
    lavender: {
      name: `라벤더`,
      dark: !1,
      bg: `#ece4ff`,
      bgTop: `#f7f3ff`,
      ink: `#1a1228`,
      sub: `#6b5d85`,
      accent: `#6a11d8`,
      hl: `#6a11d8`,
      alt: `#e3202b`,
      line: `#c3a8f2`,
    },
    violet: {
      name: `딥퍼플`,
      dark: !0,
      bg: `#1d0540`,
      bgTop: `#1d0540`,
      ink: `#ffffff`,
      sub: `#cdbfe6`,
      accent: `#6a11d8`,
      hl: `#c59bff`,
      alt: `#e3202b`,
      line: `#6a11d8`,
    },
    sky: {
      name: `스카이`,
      dark: !1,
      bg: `#dfecff`,
      bgTop: `#f2f7ff`,
      ink: `#101b2c`,
      sub: `#54677f`,
      accent: `#1559e0`,
      hl: `#1559e0`,
      alt: `#d9480f`,
      line: `#a5c4f5`,
    },
    navy: {
      name: `네이비`,
      dark: !0,
      bg: `#0a1b3d`,
      bgTop: `#0a1b3d`,
      ink: `#ffffff`,
      sub: `#bccbe6`,
      accent: `#1559e0`,
      hl: `#ffd166`,
      alt: `#d9480f`,
      line: `#1559e0`,
    },
    mint: {
      name: `민트`,
      dark: !1,
      bg: `#daf4e8`,
      bgTop: `#f1fbf6`,
      ink: `#10241c`,
      sub: `#4d6b5f`,
      accent: `#087f5b`,
      hl: `#087f5b`,
      alt: `#e3202b`,
      line: `#93d4ba`,
    },
    forest: {
      name: `딥그린`,
      dark: !0,
      bg: `#0a3527`,
      bgTop: `#0a3527`,
      ink: `#ffffff`,
      sub: `#b9d6ca`,
      accent: `#087f5b`,
      hl: `#ffd166`,
      alt: `#e3202b`,
      line: `#087f5b`,
    },
    peach: {
      name: `살구`,
      dark: !1,
      bg: `#ffe9d1`,
      bgTop: `#fff6ea`,
      ink: `#2a1a0d`,
      sub: `#7d5f45`,
      accent: `#c8430a`,
      hl: `#c8430a`,
      alt: `#1559e0`,
      line: `#f0b88a`,
    },
    mono: {
      name: `모노`,
      dark: !1,
      bg: `#eceef1`,
      bgTop: `#f9fafb`,
      ink: `#17191d`,
      sub: `#5d646e`,
      accent: `#23272e`,
      hl: `#23272e`,
      alt: `#e3202b`,
      line: `#b9bfc8`,
    },
    gold: {
      name: `블랙골드`,
      dark: !0,
      bg: `#15120c`,
      bgTop: `#15120c`,
      ink: `#ffffff`,
      sub: `#cfc5ae`,
      accent: `#946400`,
      hl: `#f5c650`,
      alt: `#e3202b`,
      line: `#946400`,
    },
    neon: {
      name: `블랙네온`,
      dark: !0,
      bg: `#040605`,
      bgTop: `#040605`,
      ink: `#ffffff`,
      sub: `#b4c2ba`,
      accent: `#0a8040`,
      hl: `#12ea66`,
      alt: `#e3202b`,
      line: `#0a8040`,
    },
    white: {
      name: `화이트`,
      dark: !1,
      bg: `#ffffff`,
      bgTop: `#ffffff`,
      ink: `#17130f`,
      sub: `#6b6563`,
      accent: `#dc262b`,
      hl: `#dc262b`,
      alt: `#6a11d8`,
      line: `#e9a5a6`,
    },
    orange: {
      name: `블랙오렌지`,
      dark: !0,
      bg: `#000000`,
      bgTop: `#000000`,
      ink: `#ffffff`,
      sub: `#c9c2bc`,
      accent: `#c2470a`,
      hl: `#ff7a1f`,
      alt: `#6a11d8`,
      line: `#c2470a`,
    },
  },
  palette = (e, t) => [
    t,
    themes[e].alt,
    [`mint`, `forest`, `neon`].includes(e) ? `#b85c00` : `#0b8457`,
    [`sky`, `navy`, `peach`].includes(e) ? `#6a11d8` : `#1559e0`,
    `#b32669`, `#475569`,
  ],
  classModes = [
    [`live`, `온라인 라이브`],
    [`offline`, `오프라인`],
    [`vod`, `VOD 제공`],
    [`consult`, `1:1컨설팅`],
    [`group`, `그룹컨설팅`],
  ],
  locationNote = `장소와 시간은 단톡방에서 별도로 안내합니다.`,
  modeKeys = classModes.map(([e]) => e),
  gradients = [
    [`on`, `그라데이션`],
    [`retro`, `레트로`],
    [`soft`, `소프트커버`],
    [`diagonal`, `사선`],
    [`collage`, `콜라주`],
    [`square`, `스퀘어`],
    [`minimal`, `미니멀`],
    [`darkgold`, `블랙골드`],
    [`note`, `모눈 노트`],
    [`bold`, `볼드`],
    [`stripe`, `스트라이프`],
    [`sunrise`, `선라이즈`],
  ],
  directions = [
    [`down`, `위 → 아래`],
    [`right`, `왼쪽 → 오른쪽`],
    [`diag`, `대각선`],
    [`glow`, `가운데 → 바깥`],
  ],
  textField = (e, t, n = {}) => ({
    key: e,
    label: t,
    kind: `text`,
    ...n,
  }),
  rangeField = (e, t, n, r, i) => ({
    key: e,
    label: t,
    kind: `range`,
    min: n,
    max: r,
    value: i,
  }),
  motionField = textField(`motion`, `움직임`, {
    kind: `select`,
    options: [
      [`none`, `없음`],
      [`shake`, `흔들림`],
      [`float`, `둥실`],
      [`pulse`, `두근`],
    ],
    hint: `이미지로 저장하면 멈춘 장면으로, GIF로 저장하면 움직이게 나옵니다.`,
  }),
  paddingField = (e, t, n, r) => ({
    key: e,
    label: t,
    kind: `pair`,
    fields: [n, r],
  }),
  highlights = {
    yellow: `#ffee3d`,
    green: `#7dfc8e`,
    purple: `#dab6ff`,
    orange: `#ffbe62`,
  },
  selectField = (e, t) =>
    textField(e, t, {
      kind: `select`,
      options: [
        [``, `글자별`],
        [`basic`, `기본`],
        ...fontKeys.map((e) => [e, fonts[e].label]),
      ],
    }),
  spacingField = (e, t) => ({
    ...rangeField(e, t, -5, 15, -0.5),
    step: 0.5,
  }),
  visibilityOptions = [
    [`on`, `보이기`],
    [`off`, `숨기기`],
  ],
  hexCode = /^#[0-9a-f]{6}$/i,
  mixColors = (e, t, n) =>
    `#` +
    [1, 3, 5]
      .map((r) =>
        Math.round(
          parseInt(e.slice(r, r + 2), 16) * (1 - n) +
            parseInt(t.slice(r, r + 2), 16) * n,
        )
          .toString(16)
          .padStart(2, `0`),
      )
      .join(``);
function blockColors(e) {
  let t = themes[e.theme];
  return [
    e.grad?.from || t.bg,
    e.grad?.to || mixColors(t.bg, e.accent || t.accent, t.dark ? 0.5 : 0.3),
  ];
}
function blockBackground(e) {
  if (e.type === `cover`) {
    let t = coverTheme(e);
    return `linear-gradient(${t.top}, ${t.bottom})`;
  }
  let t = themes[e.theme];
  if (!e.grad)
    return e.type === `hero` ? `linear-gradient(${t.bgTop}, ${t.bg})` : t.bg;
  let n = blockColors(e).join(`, `);
  return {
    down: `linear-gradient(${n})`,
    right: `linear-gradient(90deg, ${n})`,
    diag: `linear-gradient(to bottom right, ${n})`,
    glow: `radial-gradient(farthest-corner, ${n})`,
  }[e.grad.dir];
}
function gradientStyle(e) {
  if (!e.grad) return themes[e.theme].bg;
  let [t, n] = blockColors(e);
  return {
    down: [n],
    right: [t, n],
    diag: [mixColors(t, n, 0.5), n],
    glow: [-1, -0.5, 0, 0.5, 1].map((e) =>
      mixColors(t, n, Math.sqrt((1 + e * e) / 2)),
    ),
  }[e.grad.dir].join();
}
export const relativeLuminance = (e) =>
      [1, 3, 5]
        .map((t) => parseInt(e.slice(t, t + 2), 16) / 255)
        .map((e) => (e <= 0.04045 ? e / 12.92 : ((e + 0.055) / 1.055) ** 2.4))
        .reduce((e, t, n) => e + t * [0.2126, 0.7152, 0.0722][n], 0);
function contrastColor(e) {
  const n = relativeLuminance(themes[e.theme].ink);
  return Math.min(
    ...blockColors(e).map((e) => {
      let r = relativeLuminance(e);
      return (Math.max(r, n) + 0.05) / (Math.min(r, n) + 0.05);
    }),
  );
}
var blockTypes = {
    cover: {
      name: `대표이미지`,
      desc: `상세페이지와 따로 저장하는 썸네일`,
      pad: [0, 0],
      fields: [
        textField(`audience`, `강의 종류`, {
          kind: `select`,
          options: [
            [``, `무료강의용`],
            [`paid`, `유료강의용`],
            [`both`, `둘 다`],
          ],
          hint: `유료강의용은 맨 위의 제목, 시간, 배지 대신 유료강의 문구만 나옵니다.`,
        }),
        textField(`vertical`, `세로 이미지 (9:16)`, {
          kind: `select`,
          options: [
            [``, `함께 만들기`],
            [`off`, `만들지 않기`],
          ],
        }),
        textField(`mobile`, `모바일용 (3840×2160)`, {
          kind: `select`,
          options: [
            [``, `함께 만들기`],
            [`off`, `만들지 않기`],
          ],
          hint: `가로 이미지와 내용이 같고 크기만 큽니다. 저장할 때 따로 나옵니다.`,
        }),
        textField(`og`, `OG 이미지 (2:1)`, {
          kind: `select`,
          options: [
            [``, `함께 만들기`],
            [`off`, `만들지 않기`],
          ],
          hint: `링크 공유용 1200×600 이미지입니다. 무료강의용으로만 만들어집니다.`,
        }),
        textField(`strip`, `띠배너 (3840×800)`, {
          kind: `select`,
          options: [
            [``, `함께 만들기`],
            [`off`, `만들지 않기`],
          ],
          hint: `내용은 가운데에 모이고 양옆은 배경색으로 채워집니다.`,
        }),
        textField(`premium`, `유료강의 문구`),
        textField(`label`, `맨 위 제목`),
        textField(`time`, `시간`),
        textField(`live`, `작은 배지`, {
          hint: `비우면 표시하지 않습니다.`,
        }),
        {
          ...rangeField(`bHeadSize`, `윗줄 글자 크기`, 12, 30, 22),
          hint: `무료강의 제목, 시간, 작은 배지의 크기입니다. 줄이 길면 사진에 닿지 않게 자동으로 줄어듭니다.`,
        },
        textField(`chip`, `칩 문장`),
        rangeField(`chipSize`, `칩 글자 크기`, 30, 90, 60),
        rangeField(`vChipSize`, `칩 글자 크기`, 40, 160, 84),
        rangeField(`oChipSize`, `칩 글자 크기`, 30, 90, 54),
        rangeField(`bChipSize`, `칩 글자 크기`, 8, 30, 16),
        textField(`title`, `큰 제목`, {
          kind: `area`,
          rich: !0,
          hint: `줄을 바꾼 그대로 나옵니다.`,
        }),
        rangeField(`titleSize`, `큰 제목 크기`, 60, 200, 128),
        {
          ...rangeField(`vTitleSize`, `큰 제목 크기`, 80, 320, 180),
          hint: `긴 제목은 화면 폭에 맞게 자동으로 줄어듭니다.`,
        },
        rangeField(`oTitleSize`, `큰 제목 크기`, 60, 200, 112),
        {
          ...rangeField(`bTitleSize`, `큰 제목 크기`, 14, 60, 34),
          hint: `제목을 한 줄로 이어 쓰고, 사진에 닿지 않게 자동으로 줄어듭니다.`,
        },
        textField(`photo`, `강사 사진`, {
          kind: `image`,
          photo: !0,
        }),
        rangeField(`photoSize`, `사진 크기`, 40, 160, 90),
        rangeField(`photoX`, `사진 좌우 위치`, 40, 100, 82),
        rangeField(`vPhotoSize`, `사진 크기`, 25, 100, 53),
        rangeField(`vPhotoX`, `사진 좌우 위치`, 0, 100, 50),
        rangeField(`bPhotoSize`, `사진 크기`, 40, 200, 92),
        rangeField(`oPhotoSize`, `사진 크기`, 40, 160, 94),
        rangeField(`oPhotoX`, `사진 좌우 위치`, 40, 100, 79),
        rangeField(`bPhotoX`, `사진 좌우 위치`, 20, 85, 69),
        {
          ...rangeField(`photoY`, `사진 상하 위치`, -40, 40, 0),
          hint: `오른쪽으로 갈수록 사진이 위로 올라가고, 왼쪽으로 갈수록 아래로 내려갑니다.`,
        },
        {
          ...rangeField(`vPhotoY`, `사진 상하 위치`, -40, 40, 0),
          hint: `오른쪽으로 갈수록 사진이 위로 올라가고, 왼쪽으로 갈수록 아래로 내려갑니다.`,
        },
        {
          ...rangeField(`oPhotoY`, `사진 상하 위치`, -40, 40, 0),
          hint: `오른쪽으로 갈수록 사진이 위로 올라가고, 왼쪽으로 갈수록 아래로 내려갑니다.`,
        },
        {
          ...rangeField(`bPhotoY`, `사진 상하 위치`, -40, 40, 0),
          hint: `오른쪽으로 갈수록 사진이 위로 올라가고, 왼쪽으로 갈수록 아래로 내려갑니다.`,
        },
        textField(`nick`, `강사 닉네임`),
        textField(`name`, `강사명`),
        rangeField(`nameSize`, `강사명 크기`, 24, 120, 52),
        rangeField(`vNameSize`, `강사명 크기`, 40, 200, 88),
        rangeField(`oNameSize`, `강사명 크기`, 24, 120, 48),
        rangeField(`bNameSize`, `강사명 크기`, 8, 40, 17),
        textField(`namePos`, `이름 위치`, {
          kind: `select`,
          options: [
            [``, `사진 오른쪽 아래`],
            [`left`, `사진 왼쪽`],
          ],
        }),
        textField(`nameAlign`, `별, 닉네임, 강사명 정렬`, {
          kind: `select`,
          options: [
            [`left`, `왼쪽`],
            [``, `가운데`],
            [`right`, `오른쪽`],
          ],
        }),
        textField(`stars`, `별 다섯 개`, {
          kind: `select`,
          options: visibilityOptions,
        }),
        textField(`bg`, `배경색`, {
          kind: `select`,
          options: Object.entries(coverThemes).map(([e, t]) => [e, t.name]),
        }),
        textField(`props`, `배경 그림`, {
          kind: `items`,
          fields: [
            textField(`kind`, `종류`),
            textField(`x`, `좌우`),
            textField(`y`, `상하`),
            textField(`size`, `크기`),
            textField(`vx`, `좌우`),
            textField(`vy`, `상하`),
            textField(`vsize`, `크기`),
            textField(`bx`, `좌우`),
            textField(`by`, `상하`),
            textField(`bsize`, `크기`),
          ],
        }),
        rangeField(`propsOpacity`, `배경 그림 진하기`, 10, 100, 80),
      ],
      data: {
        audience: ``,
        vertical: ``,
        mobile: ``,
        strip: ``,
        premium: `프리미엄 강의`,
        label: `무료강의`,
        time: `12.15(화) 저녁 7시`,
        live: `LIVE`,
        chip: `지금 당장 월급 만드는`,
        chipSize: `60`,
        title: `AI 숏폼 대행
수익화`,
        titleSize: `128`,
        photo: ``,
        photoSize: `90`,
        photoX: `82`,
        nick: `숏폼 대행 대표`,
        name: `{붓:강사 이름}`,
        nameSize: `52`,
        namePos: ``,
        stars: `on`,
        bg: `red`,
        props: [newProp(`coins`), newProp(`arrows`)],
        propsOpacity: `80`,
      },
    },
    promo: {
      name: `모션 배너`,
      desc: `떨어지는 돈과 흔들리는 시계`,
      pad: [0, 0],
      fields: [
        textField(`round`, `기수`, {
          plain: !0,
        }),
        textField(`seats`, `선착순 인원`, {
          plain: !0,
          hint: `아래 문구의 O기와 OO명이 이 숫자로 바뀝니다.`,
        }),
        textField(`teacher`, `강사명`, {
          hint: `첫 줄 위에 강사명과 × 표시가 함께 나옵니다. 비우면 둘 다 표시하지 않습니다.`,
        }),
        textField(`line1`, `첫 줄`),
        textField(`line2`, `둘째 줄`, {
          rich: !0,
        }),
        textField(`pill`, `가운데 배지`, {
          rich: !0,
        }),
        textField(`bottom`, `아래 문구`, {
          kind: `area`,
          rich: !0,
          hint: `줄을 바꾸면 여러 줄로 나오고, 배너가 그만큼 길어집니다.`,
        }),
        textField(`coins`, `떨어지는 돈`, {
          kind: `select`,
          options: visibilityOptions,
        }),
        textField(`clock`, `흔들리는 시계`, {
          kind: `select`,
          options: visibilityOptions,
        }),
      ],
      data: {
        teacher: ``,
        round: `2`,
        seats: `20`,
        line1: `비즈업클래스 O기`,
        line2: `특별혜택`,
        pill: `각반 선착순 OO명`,
        bottom: `각반 선착순 얼리버드 *OO명* 특별할인`,
        coins: `on`,
        clock: `on`,
      },
    },
    hero: {
      name: `첫 화면`,
      desc: `이미지와 큰 헤드라인`,
      pad: [90, 30],
      fields: [
        textField(`image`, `이미지`, {
          kind: `image`,
        }),
        motionField,
        textField(`lines`, `헤드라인`, {
          kind: `area`,
          rich: !0,
          hint: `줄마다 흰 상자가 하나씩 생깁니다.`,
        }),
        textField(`pill`, `마감 안내`),
        textField(`note`, `보조 문구`, {
          kind: `area`,
        }),
      ],
      data: {
        image: `builtin:clock`,
        lines: `*얼리버드* 특가로
선점하세요!`,
        pill: `1월 4일(월) 밤 12시 마감`,
        note: `마감 이후에는 정가로 판매됩니다.`,
      },
    },
    price: {
      name: `가격`,
      desc: `정가에서 할인가로`,
      pad: [20, 90],
      fields: [
        {
          key: "pricePosition",
          label: "정가 위치",
          kind: "select",
          options: [
            ["", "할인가 왼쪽"],
            ["above", "할인가 위"],
          ],
        },
        textField(`labelSize`, `반 이름 크기`, {
          kind: `range`,
          min: 18,
          max: 70,
          value: 26,
        }),
        textField(`items`, `가격 목록`, {
          kind: `items`,
          itemName: `가격`,
          titleKey: `label`,
          blank: {
            label: `새 반`,
            before: ``,
            after: `99`,
            unit: `만원`,
          },
          fields: [
            textField(`label`, `반 이름`),
            textField(`before`, `정가`, {
              hint: `비우면 할인가만 표시됩니다.`,
            }),
            textField(`after`, `할인가`),
            textField(`unit`, `단위`),
            textField(`monthly`, `월 금액 직접 입력`, {
              hint: `비우면 할인가를 개월 수로 나눠 자동으로 계산합니다. 직접 쓸 때는 단위까지 쓰세요. 예: 23.3만원`,
            }),
          ],
        }),
        {
          ...rangeField(`priceSize`, `가격 글자 크기`, 60, 180, 142),
          hint: `할인가 숫자 크기입니다. 정가, 화살표, 단위도 같은 비율로 함께 바뀝니다.`,
        },
        textField(`months`, `무이자 할부 개월 수`, {
          plain: !0,
          hint: `월 금액은 할인가를 이 개월 수로 나눠 소수점 첫째 자리까지 계산합니다.`,
        }),
        textField(`installment`, `무이자 할부 줄`, {
          kind: `select`,
          options: [
            [``, `보이기`],
            [`off`, `숨기기`],
          ],
        }),
        textField(`discountBadge`, `할인 금액 배지`, {
          kind: `select`,
          options: [
            [``, `보이기`],
            [`off`, `숨기기`],
          ],
          hint: `정가에서 할인가를 뺀 금액이 자동으로 들어갑니다. 정가가 비어 있으면 나오지 않습니다.`,
        }),
        textField(`offWord`, `배지 아래 글자`, {
          plain: !0,
        }),
      ],
      data: {
        labelSize: `26`,
        priceSize: "142",
        pricePosition: "above",
        months: `12`,
        offWord: `할인`,
        items: [
          {
            label: `부업반`,
            before: `329`,
            after: `279`,
            unit: `만원`,
          },
          {
            label: `연봉1억반`,
            before: `399`,
            after: `349`,
            unit: `만원`,
          },
        ],
      },
    },
    title: {
      name: `섹션 제목`,
      desc: `새 섹션을 여는 제목`,
      pad: [80, 40],
      fields: [
        textField(`eyebrow`, `맨 위 영문`),
        textField(`image`, `이미지`, {
          kind: `image`,
        }),
        motionField,
        textField(`badge`, `배지`),
        textField(`small`, `작은 제목`, { kind: `area` }),
        rangeField(`titleGap`, `작은 제목과 큰 제목 간격 (px)`, -20, 120, 0),
        textField(`title`, `큰 제목`, {
          kind: `area`,
          rich: !0,
        }),
        textField(`desc`, `설명`, {
          kind: `area`,
          rich: !0,
        }),
        textField(`ribbon`, `풀린 선물 끈 배경`, {
          kind: `select`,
          options: [
            [`on`, `보이기`],
            [``, `숨기기`],
          ],
          hint: `끈 색은 이 블록의 강조색을 따릅니다.`,
        }),
      ],
      data: {
        ribbon: ``,
        eyebrow: ``,
        image: `builtin:phone`,
        badge: ``,
        small: `강의 이름`,
        title: `*강의 커리큘럼*`,
        desc: ``,
      },
    },
    label: {
      name: `소제목`,
      desc: `반 이름, 구분용 라벨`,
      pad: [50, 20],
      fields: [
        textField(`text`, `소제목`),
        textField(`style`, `모양`, {
          kind: `select`,
          options: [
            [`solid`, `색 채움`],
            [`white`, `흰 바탕`],
          ],
        }),
        textField(`desc`, `설명`, {
          kind: `area`,
          rich: !0,
        }),
      ],
      data: {
        text: `부업반`,
        style: `solid`,
        desc: `온라인 Zoom으로 라이브 진행됩니다.`,
      },
    },
    benefits: {
      name: `혜택`,
      desc: `번호가 붙는 혜택 카드`,
      pad: [40, 40],
      fields: [
        textField(`tag`, `번호 앞 글자`),
        textField(`start`, `시작 번호`, {
          plain: !0,
          hint: `혜택을 나눠 쓸 때 이어지는 번호를 넣으세요.`,
        }),
        textField(`items`, `혜택 목록`, {
          kind: `items`,
          itemName: `혜택`,
          titleKey: `title`,
          blank: {
            title: `새 혜택`,
            format: ``,
            value: ``,
            mark: ``,
            mark2: "",
          },
          fields: [
            textField(`title`, `혜택`, {
              kind: `area`,
              rich: !0,
            }),
            textField(`mark`, `형광색`, {
              kind: `select`,
              options: [
                [``, `없음`, `transparent`],
                [`yellow`, `노랑`, highlights.yellow],
                [`green`, `녹색`, highlights.green],
                [`purple`, `보라`, highlights.purple],
                [`orange`, `주황`, highlights.orange],
              ],
            }),
            textField("mark2", "두 번째 줄 형광색", { kind:"select", options:[] }),
            textField(`format`, `자료 형식`, {
              kind: `select`,
              options: [
                [``, `없음`],
                [`pdf`, `PDF`],
                [`vod`, `VOD`],
                ["license", "프로그램 이용권"],
              ],
            }),
            textField(`value`, `가치 / 부연`),
            textField(`mockup`, `책 표지 목업`, {
              kind: `select`,
              options: [
                [``, `사용 안 함`],
                ...gradients.map(([e, t]) => [e, t]),
              ],
              hint: `이 혜택의 제목이 표지에 자동으로 들어갑니다.`,
            }),
            textField(`mockupFont`, `표지 글꼴`, {
              kind: `select`,
              options: [
                [``, `기본`],
                ...fontKeys.map((e) => [e, fonts[e].label]),
              ],
            }),
            textField(`image`, `혜택 이미지`, {
              kind: `image`,
            }),
          ],
        }),
        {
          ...selectField(`titleFont`, `혜택 문장 글꼴`),
          hint: `글자별은 글자마다 고른 글꼴을 그대로 쓰고, 나머지는 이 블록의 모든 혜택을 한 글꼴로 바꿉니다.`,
        },
        rangeField("chipRadius", "자료형식 칩 둥글기", 0, 50, 50),
        rangeField(`titleSize`, `혜택 문장 크기`, 20, 70, 37),
        spacingField(`titleSpacing`, `혜택 문장 자간`),
        selectField(`valueFont`, `가치 / 부연 글꼴`),
        rangeField(`valueSize`, `가치 / 부연 크기`, 16, 50, 25),
        spacingField(`valueSpacing`, `가치 / 부연 자간`),
        selectField(`tagFont`, `혜택 번호 글꼴`),
        spacingField(`tagSpacing`, `혜택 번호 자간`),
        paddingField(
          `linkY`,
          `카드 안 위아래 여백`,
          rangeField(`top`, `위`, 0, 120, 44),
          rangeField(`bottom`, `아래`, 0, 120, 34),
        ),
        paddingField(
          `linkX`,
          `카드 안 좌우 여백`,
          rangeField(`left`, `왼쪽`, 0, 200, 40),
          rangeField(`right`, `오른쪽`, 0, 200, 40),
        ),
        textField(`imagePos`, `혜택 이미지 위치`, {
          kind: `select`,
          options: [
            [``, `위`],
            [`left`, `왼쪽`],
            [`right`, `오른쪽`],
          ],
        }),
        rangeField(`imageSize`, `혜택 이미지 크기`, 60, 500, 200),
        rangeField(`mockupSize`, `책 목업 높이`, 200, 800, 440),
        textField(`mockupBrand`, `책 표지 하단 문구`, {
          plain: !0,
          hint: `브랜드나 강사 이름을 넣으세요. 비우면 표시하지 않습니다.`,
        }),
        rangeField(`gap`, `혜택 사이 간격`, 20, 120, 34),
        textField(`shadow`, `카드 그림자`, {
          kind: `select`,
          options: [
            [``, `없음`],
            [`soft`, `은은하게`],
            [`strong`, `진하게`],
            [`glow`, `빛 번짐`],
          ],
          hint: `어두운 배경에서는 그림자가 잘 보이지 않으니 빛 번짐을 써보세요.`,
        }),
      ],
      data: {
        tag: `혜택`,
        start: `1`,
        items: [
          {
            title: `첫 번째 혜택을
입력하세요`,
            value: `(00만원 상당)`,
          },
          {
            title: `두 번째 혜택을
입력하세요`,
            value: `(00만원 상당)`,
          },
        ],
      },
    },
    gifts: {
      name: `선물 카드`,
      desc: `그림이 들어간 선물 목록`,
      pad: [0, 0],
      fields: [
        textField(`pill`, `맨 위 알약 문구`, {
          hint: `비우면 표시하지 않습니다.`,
        }),
        textField(`heading`, `제목`, {
          kind: `area`,
          rich: !0,
        }),
        textField(`big`, `강조 제목`, {
          kind: `area`,
          rich: !0,
          hint: `강조색으로 크게 나옵니다.`,
        }),
        textField(`sub`, `부제`),
        textField(`tag`, `번호 앞 글자`),
        textField(`start`, `시작 번호`, {
          plain: !0,
        }),
        textField(`button`, `카드 버튼 문구`, {
          hint: `비우면 버튼을 표시하지 않습니다.`,
        }),
        textField(`items`, `선물 목록`, {
          kind: `items`,
          itemName: `선물`,
          titleKey: `title`,
          blank: {
            format: `PDF`,
            quote: ``,
            title: `새 선물`,
            image: ``,
          },
          fields: [
            textField(`format`, `형식 칩`, {
              hint: `PDF, 양식, 이용권처럼 짧게 쓰세요. 비우면 표시하지 않습니다.`,
            }),
            textField(`quote`, `강조색 한 줄`, {
              hint: `따옴표는 자동으로 붙습니다.`,
            }),
            textField(`title`, `선물 이름`, {
              kind: `area`,
              rich: !0,
            }),
            textField(`image`, `그림`, {
              kind: `image`,
            }),
          ],
        }),
        rangeField(`titleSize`, `선물 이름 크기`, 24, 60, 36),
        rangeField(`imageSize`, `그림 크기`, 200, 420, 310),
        textField(`ctaSmall`, `아래 상자 작은 글`),
        textField(`ctaBig`, `아래 상자 큰 글`, {
          kind: `area`,
          rich: !0,
        }),
        textField(`ctaNote`, `아래 상자 안내`, {
          hint: `세 칸을 모두 비우면 아래 상자를 표시하지 않습니다.`,
        }),
      ],
      data: {
        bg: ``,
        pill: `지금 신청하면 전부 드립니다`,
        heading: `12가지 특별 선물`,
        big: `신청자 전원 무료 제공`,
        sub: `릴스 기획부터 광고주 계약까지, 바로 쓰는 실전 자료`,
        tag: `선물`,
        start: `1`,
        button: `신청자 전원 제공`,
        titleSize: `36`,
        imageSize: `310`,
        items: [
          {
            format: `PDF`,
            quote: `첫 3초면 끝납니다`,
            title: `스크롤을 멈추게 하는
후킹 문구 공식 60선`,
            image: `builtin:g01`,
          },
          {
            format: `양식`,
            quote: `칸만 채우면 기획 끝`,
            title: `바로 찍을 수 있는
릴스 기획서 양식`,
            image: `builtin:g02`,
          },
          {
            format: `PDF`,
            quote: `이미 터진 영상만 모았다`,
            title: `업종별 조회수 10만+
릴스 38선`,
            image: `builtin:g03`,
          },
          {
            format: `PDF`,
            quote: `첫 만남에서 계약까지`,
            title: `광고주 마음을 여는
첫 미팅 질문지`,
            image: `builtin:g04`,
          },
          {
            format: `이용권`,
            quote: `직접 써보고 결정하세요`,
            title: `숏츠 사이트
2일 체험권`,
            image: `builtin:g05`,
          },
          {
            format: `PDF`,
            quote: `답장 오는 문장은 따로 있다`,
            title: `반응을 부르는
캡션 · 디엠 작성 규칙`,
            image: `builtin:g06`,
          },
          {
            format: `양식`,
            quote: `끝까지 넘기게 만드는`,
            title: `저장 부르는
캐러셀 6장 구성표`,
            image: `builtin:g07`,
          },
          {
            format: `PDF`,
            quote: `클릭은 한 줄에서 갈린다`,
            title: `썸네일 문구 ·
폰트 가이드`,
            image: `builtin:g08`,
          },
          {
            format: `PDF`,
            quote: `다시 찍는 일 없게`,
            title: `실수 없는
촬영 전 체크리스트`,
            image: `builtin:g09`,
          },
          {
            format: `양식`,
            quote: `부르는 게 값이 되도록`,
            title: `그대로 보내는
릴스 대행 견적표 양식`,
            image: `builtin:g10`,
          },
          {
            format: `양식`,
            quote: `혼자서도 멈추지 않게`,
            title: `결과까지 이어지는
4주 실행 미션표`,
            image: `builtin:g11`,
          },
          {
            format: `1:1 피드백`,
            quote: `내 대본, 뭐가 문제일까?`,
            title: `전문가가 직접 보는
내 대본 1회 평가권`,
            image: `builtin:g12`,
          },
        ],
        ctaSmall: `12가지 실전 자료`,
        ctaBig: `전부 무료로 드립니다`,
        ctaNote: `라이브 신청자 전원에게 보내드려요`,
      },
    },
    premium: {
      name: `프리미엄 추가홍보`,
      desc: `상위 반을 따로 알리는 섹션`,
      pad: [0, 0],
      fields: [
        textField(`pill`, `맨 위 알약 문구`, {
          hint: `비우면 표시하지 않습니다.`,
        }),
        textField(`title`, `큰 제목`, {
          kind: `area`,
          rich: !0,
        }),
        textField(`image`, `가운데 그림`, {
          kind: `image`,
        }),
        textField(`dates`, `클립보드 일정`, {
          kind: `area`,
          plain: !0,
          hint: `한 줄에 하나씩 쓰세요. 비우면 클립보드를 표시하지 않습니다.`,
        }),
        textField(`boxTitle`, `검은 상자 제목`, {
          kind: `area`,
          rich: !0,
          hint: `*별표*로 감싼 글자는 강조색으로 나옵니다.`,
        }),
        textField(`points`, `체크 항목`, {
          kind: `area`,
          plain: !0,
          hint: `한 줄에 하나씩 쓰세요. 비우면 체크 목록을 표시하지 않습니다.`,
        }),
        textField(`msgTop`, `아래 문구 윗부분`, {
          kind: `area`,
          rich: !0,
        }),
        textField(`msgMark`, `형광 상자 문구`, {
          plain: !0,
          hint: `강조색 상자 안에 들어갑니다. 비우면 표시하지 않습니다.`,
        }),
        textField(`msgBottom`, `아래 문구 아랫부분`, {
          kind: `area`,
          rich: !0,
        }),
        textField(`button`, `맨 아래 알약 문구`, {
          hint: `비우면 표시하지 않습니다.`,
        }),
        textField(`bottomImage`, `맨 아래 그림`, {
          kind: `image`,
        }),
        rangeField(`titleSize`, `큰 제목 크기`, 60, 180, 120),
        rangeField(`textSize`, `본문 글자 크기`, 30, 70, 52),
      ],
      data: {
        bg: ``,
        pill: `여기서 끝이 아닙니다!`,
        title: `강제 실행반`,
        image: `builtin:g16`,
        dates: `10월 18일(일)\n10월 25일(일)`,
        boxTitle: `두번의 *오프라인 과정* 추가!`,
        points: `사업자등록\n상품 찾기, 상세페이지 만들기\n광고 만들기, 광고보고서 보기`,
        msgTop: `강사와 코치진이 직접 옆에서`,
        msgMark: `하나하나 같이 만들어서`,
        msgBottom: `결국 *2개의 상품*을 성공적으로\n*런칭*할 수 있게`,
        button: `멱살 끌고 가드립니다!`,
        bottomImage: `builtin:g17`,
        titleSize: `120`,
        textSize: `52`,
      },
    },
    curriculum: {
      name: `커리큘럼`,
      desc: `주차별 강의 내용`,
      pad: [20, 50],
      fields: [
        textField(`items`, `강의 목록`, {
          kind: `items`,
          itemName: `강의`,
          titleKey: `title`,
          blank: {
            week: `1주`,
            date: ``,
            mode: `live`,
            title: `새 강의`,
            bullets: ``,
            note: ``,
          },
          fields: [
            textField(`week`, `주차`),
            textField(`date`, `일시`),
            textField(`mode`, `수업 방식`, {
              kind: `select`,
              options: classModes,
              hint: `강의 일정 달력에서도 같은 색으로 표시할 수 있습니다.`,
            }),
            textField(`title`, `강의 제목`),
            textField(`bullets`, `내용`, {
              kind: `area`,
              rich: !0,
              hint: `한 줄에 하나씩 입력하세요.`,
            }),
            textField(`note`, `추가 안내`, {
              kind: `area`,
            }),
          ],
        }),
        textField(`offlineNote`, `오프라인 카드 하단 안내`, {
          kind: `area`,
          rich: !0,
          hint: `수업 방식이 오프라인인 카드에만 나옵니다. 비우면 표시하지 않습니다.`,
        }),
        {
          ...selectField(`titleFont`, `강의 제목 글꼴`),
          hint: `글자별은 글자마다 고른 글꼴을 그대로 쓰고, 나머지는 이 블록의 모든 강의를 한 글꼴로 바꿉니다.`,
        },
        rangeField(`titleSize`, `강의 제목 크기`, 20, 70, 38),
        spacingField(`titleSpacing`, `강의 제목 자간`),
        selectField(`bodyFont`, `내용 글꼴`),
        rangeField(`bodySize`, `내용 크기`, 16, 50, 26),
        spacingField(`bodySpacing`, `내용 자간`),
      ],
      data: {
        offlineNote: locationNote,
        items: [
          {
            week: `1주`,
            date: `1월 7일(목) 저녁 8시`,
            mode: `live`,
            title: `OT - 강의 소개`,
            bullets: `배울 내용을 입력하세요
한 줄에 하나씩 입력하세요`,
            note: ``,
          },
        ],
      },
    },
    guide: {
      name: `안내 문구`,
      desc: `커리큘럼 아래에 붙는 강조 글`,
      pad: [70, 70],
      fields: [
        textField(`text`, `안내 문구`, {
          kind: `area`,
          rich: !0,
          hint: `빈 줄을 넣으면 문단이 나뉩니다.`,
        }),
        rangeField(`size`, `글자 크기`, 24, 70, 42),
      ],
      data: {
        text: `*끝까지 완성*할 수 있도록
강사가 직접 *하나하나*
*옆에 붙어서 알려드립니다.*

처음 시작하는 분들을 위해 준비했습니다.`,
        size: `42`,
      },
    },
    calendar: {
      name: `강의 일정`,
      desc: `수업일을 표시한 달력`,
      pad: [20, 40],
      fields: [
        textField(`months`, `달력`, {
          kind: `months`,
        }),
        textField(`legend1`, `온라인 라이브 설명`),
        textField(`legend2`, `오프라인 설명`),
        textField(`legend3`, `VOD 제공 설명`),
        textField(`legend4`, `1:1컨설팅 설명`),
        textField(`legend5`, `그룹컨설팅 설명`),
        textField(`legend6`, `여러 수업 설명`),
      ],
      data: {
        months: [
          {
            year: 2027,
            month: 1,
            marks: {},
          },
        ],
        legend1: `온라인 라이브 강의`,
        legend2: ``,
        legend3: ``,
        legend4: ``,
      },
    },
    notice: {
      name: `유의사항`,
      desc: `안내와 환불 규정`,
      pad: [10, 90],
      fields: [
        textField(`title`, `제목`),
        textField(`items`, `항목`, {
          kind: `items`,
          itemName: `항목`,
          titleKey: `text`,
          blank: {
            text: ``,
          },
          fields: [
            textField(`text`, `내용`, {
              kind: `area`,
              rich: !0,
            }),
          ],
        }),
      ],
      data: {
        title: `유의사항`,
        items: [
          {
            text: `강의 일정은 사정에 따라 변경될 수 있습니다.`,
          },
          {
            text: `환불 규정을 입력하세요.`,
          },
        ],
      },
    },
    text: {
      name: `자유 문구`,
      desc: `제목과 본문`,
      pad: [70, 70],
      fields: [
        textField(`title`, `제목`, {
          kind: `area`,
          rich: !0,
        }),
        textField(`body`, `본문`, {
          kind: `area`,
          rich: !0,
        }),
      ],
      data: {
        title: `이런 분께
*추천합니다*`,
        body: `본문을 입력하세요.`,
      },
    },
    image: {
      name: `이미지`,
      desc: `후기 캡처, 강사 사진`,
      pad: [0, 0],
      fields: [
        textField(`image`, `이미지`, {
          kind: `image`,
        }),
        motionField,
        textField(`fit`, `너비`, {
          kind: `select`,
          options: [
            [`full`, `화면 가득`],
            [`inset`, `좌우 여백`],
          ],
        }),
        textField(`caption`, `설명`),
      ],
      data: {
        image: ``,
        fit: `full`,
        caption: ``,
      },
    },
    hook: {
      name: `공감 문구`,
      desc: `질문과 그림, 강조 띠`,
      pad: [90, 0],
      fields: [
        textField(`badge`, `맨 위 배지`),
        textField(`lines`, `공감 문구`, {
          kind: `area`,
          rich: !0,
          hint: `줄마다 밑줄이 하나씩 생깁니다.`,
        }),
        textField(`bar`, `세로선`, {
          kind: `select`,
          options: visibilityOptions,
        }),
        textField(`image`, `이미지`, {
          kind: `image`,
        }),
        motionField,
        textField(`banner`, `강조 띠 문구`),
        textField(`rays`, `배경 빛줄기`, {
          kind: `select`,
          options: visibilityOptions,
        }),
      ],
      data: {
        badge: `2026년`,
        lines: `이제는 *바뀌고 싶은데*
어떻게 해야할지 몰라서
답답하셨나요?`,
        bar: `on`,
        image: `builtin:find`,
        banner: `잘 찾아오셨습니다!`,
        rays: `on`,
      },
    },
    teacher: {
      name: `강사 소개`,
      desc: `인사말, 사진, 경력`,
      pad: [90, 90],
      fields: [
        textField(`greet`, `인사말`),
        textField(`title`, `소개 문구`, {
          kind: `area`,
          rich: !0,
        }),
        textField(`deco`, `밑줄과 화살표`, {
          kind: `select`,
          options: visibilityOptions,
        }),
        textField(`photo`, `강사 사진`, {
          kind: `image`,
          photo: !0,
        }),
        rangeField(`photoSize`, `사진 높이`, 300, 1e3, 600),
        textField(`career`, `경력`, {
          kind: `area`,
          rich: !0,
          hint: `한 줄에 하나씩 입력하세요. -로 시작하면 점이 붙습니다.`,
        }),
        rangeField(`careerSize`, `경력 글자 크기`, 18, 40, 27),
      ],
      data: {
        greet: `{붓:안녕하세요!}`,
        title: `*나를 소개하는 한마디*
강사 이름입니다!`,
        deco: `on`,
        photo: ``,
        photoSize: `600`,
        career: `前) 이전 경력을 입력하세요
現) 현재 하는 일을 입력하세요
- 주요 성과를 입력하세요`,
        careerSize: `27`,
      },
    },
  },
  numericValue = (e, t = 0) =>
    e === `` || e == null || Number.isNaN(+e) ? t : +e,
  promoText = (e, t) =>
    (e.data[t] ?? ``)
      .replace(/O기/g, e.data.round ? e.data.round + `기` : ``)
      .replace(/OO명/g, e.data.seats + `명`),
  promoLines = (e) =>
    promoText(e, `bottom`).trimEnd().split(`
`),
  promoHeight = (e) => 900 + (promoLines(e).length - 1) * 76,
  promoBlockHeight = (e) => e.padTop + promoHeight(e) + e.padBottom;
function inheritStyle(e, t) {
  let n = {
    ...t.data,
  };
  for (let t of blockTypes[e.type].fields)
    if (![`tag`, `start`, `items`, `offlineNote`].includes(t.key))
      for (let r of [t.key, ...(t.fields ?? []).map((e) => e.key)])
        n[r] = e.data[r] ?? ``;
  return {
    ...t,
    data: n,
    radius: e.radius,
  };
}
var radiusDefaults = {
    cover: {
      name: `칩`,
      value: 50,
    },
    promo: {
      name: `가운데 배지`,
      value: 50,
    },
    hero: {
      name: `마감 안내`,
      value: 50,
    },
    price: {
      name: `반 이름표`,
      value: 50,
    },
    title: {
      name: `배지`,
      value: 50,
    },
    label: {
      name: `소제목`,
      value: 14,
    },
    benefits: {
      name: `번호표`,
      value: 10,
    },
    gifts: {
      name: `카드`,
      value: 40,
    },
    curriculum: {
      name: `주차·일시`,
      value: 8,
    },
    hook: {
      name: `배지`,
      value: 28,
    },
    teacher: {
      name: `경력 상자`,
      value: 34,
    },
  },
  newId = () =>
    Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
function createBlock(e, t, n = {}, r) {
  let [i, a] = r ?? blockTypes[e].pad;
  return {
    id: newId(),
    type: e,
    theme: t,
    accent: ``,
    hidden: !1,
    padTop: i,
    padBottom: a,
    data: {
      ...structuredClone(blockTypes[e].data),
      ...n,
    },
  };
}
function blockContext(e, t) {
  let n = e
      .slice(
        0,
        e.findIndex((e) => e.id === t.id),
      )
      .filter((e) => !e.hidden && e.type !== `cover`),
    r = n.at(-1),
    i = t;
  if (t.type === `calendar`)
    for (let e of n.toReversed()) {
      if (e.type === `curriculum`) {
        i = e;
        break;
      }
      if (e.type === `title` || e.type === `hero` || e.type === `promo`) break;
    }
  return {
    above: r ? gradientStyle(r) : `#ffffff`,
    palette: palette(i.theme, i.accent || themes[i.theme].accent).join(),
  };
}
function validateField(e, t, n) {
  if (typeof e != `string` || !t) return typeof e == `string` ? e : ``;
  let r = fontKeys.includes(t) ? fonts[t] : null;
  return e
    .split(
      `
`,
    )
    .map((e) => {
      let t = renderText(e, n)
        .map((e) => (e.hl ? `*${e.text}*` : e.text))
        .join(``);
      return r && t.trim() ? r.open + t + `}` : t;
    }).join(`
`);
}
function normalizeBlock(e) {
  if (
    e?.type === `cover` &&
    e.data &&
    (`nameFont` in e.data || `titleFont` in e.data || !(`premium` in e.data))
  ) {
    let { nameFont: t, titleFont: n, ...r } = e.data;
    return {
      ...e,
      data: {
        audience: ``,
        vertical: ``,
        premium: `프리미엄 강의`,
        ...r,
        name: validateField(r.name, t, !1),
        title: validateField(r.title, n, !0),
      },
    };
  }
  if (e?.type === `benefits` && typeof e.data?.spacing == `string`) {
    let { spacing: t, ...n } = e.data;
    return {
      ...e,
      data: {
        titleSpacing: t,
        valueSpacing: t,
        tagSpacing: t,
        ...n,
      },
    };
  }
  if (e?.type === `curriculum` && Array.isArray(e.data?.items)) {
    let t = e.data.items.map((e) => {
      if (!e || e.mode || !e.tag) return e;
      let { tag: t, ...n } = e;
      return {
        ...n,
        mode: /오프라인/.test(t)
          ? `offline`
          : /VOD|녹화|다시보기/i.test(t)
            ? `vod`
            : `live`,
      };
    });
    return {
      ...e,
      data: {
        offlineNote: locationNote,
        ...e.data,
        items: t,
      },
    };
  }
  if (
    e?.type !== `notice` ||
    !e.data ||
    e.data.items ||
    typeof e.data.lines != `string`
  )
    return e;
  let { lines: t, ...n } = e.data;
  return {
    ...e,
    data: {
      ...n,
      items: t
        .split(
          `
`,
        )
        .filter((e) => e.trim())
        .map((e) => ({
          text: e,
        })),
    },
  };
}
function parseProject(e) {
  let n = e;
  if (!n || !Array.isArray(n.blocks))
    throw Error(`이 앱에서 내보낸 프로젝트 파일이 아닙니다.`);
  let r = (e) =>
      typeof e == `string` || typeof e == `number` ? String(e) : ``,
    i = (e, t) =>
      typeof e == `number` && Number.isFinite(e)
        ? Math.min(200, Math.max(0, e))
        : t,
    a = (e, n) => {
      let i = {};
      for (let o of e) {
        let e = n[o.key];
        o.kind === `items`
          ? (i[o.key] = (Array.isArray(e) ? e : []).map((e) =>
              ({ ...a(o.fields, e ?? {}), ...(typeof e?.sourceId === "string" ? { sourceId:e.sourceId } : {}) }),
            ))
          : o.kind === `months`
            ? (i[o.key] = (Array.isArray(e) ? e : [])
                .filter(
                  (e) =>
                    e &&
                    e.year >= 2e3 &&
                    e.year <= 2100 &&
                    e.month >= 1 &&
                    e.month <= 12,
                )
                .map((e) => ({
                  year: Math.floor(e.year),
                  month: Math.floor(e.month),
                  marks: Object.fromEntries(
                    Object.entries(e.marks ?? {}).filter(([, e]) =>
                      [1, 2, 3, 4, 5, 6].includes(e),
                    ),
                  ),
                })))
            : o.kind === `image`
              ? (i[o.key] =
                  /^data:image\//.test(r(e)) ||
                  giftOptions.some(([t]) => e === `builtin:` + t)
                    ? r(e)
                    : ``)
              : o.kind === `pair`
                ? Object.assign(
                    i,
                    {
                      [o.key]: r(e),
                    },
                    a(o.fields, n),
                  )
                : (i[o.key] = r(e));
      }
      return i;
    },
    o = n.blocks
      .filter((e) => e && Object.hasOwn(blockTypes, e.type))
      .map(normalizeBlock)
      .map((e) => {
        let t = blockTypes[e.type];
        return {
          id: newId(),
          type: e.type,
          theme: Object.hasOwn(themes, e.theme) ? e.theme : `blush`,
          accent: /^#[0-9a-f]{6}$/i.test(r(e.accent)) ? e.accent : ``,
          hidden: e.hidden === !0,
          padTop: i(e.padTop, t.pad[0]),
          padBottom: i(e.padBottom, t.pad[1]),
          data: a(t.fields, e.data ?? {}),
          ...(typeof e.courseSource?.id === "string" && typeof e.courseSource.key === "string" &&
              e.courseSource.data && typeof e.courseSource.data === "object" ? {
            courseSource: {
              id: e.courseSource.id, key: e.courseSource.key, revision: Number(e.courseSource.revision),
              data: a(t.fields.filter(f => Object.hasOwn(e.courseSource.data,f.key)), e.courseSource.data),
              ...(Array.isArray(e.courseSource.settings?.selected) ? { settings: {
                selected:e.courseSource.settings.selected.filter(id=>typeof id==="string"),
                mapping:Object.fromEntries(Object.entries(e.courseSource.settings.mapping || {}).filter(([,v])=>typeof v==="string")),
                differences:e.courseSource.settings.differences===true,
                prices:e.courseSource.settings.prices!==false, gifts:e.courseSource.settings.gifts!==false,
                calendar:e.courseSource.settings.calendar!==false, lessons:e.courseSource.settings.lessons!==false,
              }} : {}),
            },
          } : {}),
          ...(typeof e.radius == `number` && e.radius >= 0 && e.radius <= 50
            ? {
                radius: e.radius,
              }
            : {}),
          ...(typeof e.arch == `number` && e.arch > 0 && e.arch <= 200
            ? {
                arch: e.arch,
              }
            : {}),
          ...(directions.some(([t]) => t === e.grad?.dir)
            ? {
                grad: {
                  dir: e.grad.dir,
                  from: hexCode.test(r(e.grad.from)) ? e.grad.from : ``,
                  to: hexCode.test(r(e.grad.to)) ? e.grad.to : ``,
                },
              }
            : {}),
          ...(e.padLink === !0
            ? {
                padLink: !0,
              }
            : {}),
        };
      });
  return {
    id: newId(),
    name: r(n.name) || `불러온 상세페이지`,
    kind: n.kind === `thumb` ? `thumb` : `page`,
    updatedAt: Date.now(),
    blocks: o,
  };
}
var giftCache = new Map(),
  giftSources = Object.fromEntries(
    await Promise.all(
      Object.entries({
        g01: [345, 390],
        g02: [343, 390],
        g03: [338, 390],
        g04: [361, 390],
        g05: [364, 390],
        g06: [342, 390],
        g07: [364, 390],
        g08: [353, 390],
        g09: [359, 390],
        g10: [337, 390],
        g11: [364, 390],
        g12: [353, 390],
        g13: [251, 246],
        g14: [362, 265],
        g15: [363, 262],
      }).map(async ([e, [t, n]]) => {
        try {
          let [r, i] = await Promise.all(
            [`b`, `a`].map(async (t) => {
              let n = await fetch(
                new URL(`./gifts/${e}${t}.webp`, import.meta.url),
              );
              if (!n.ok) throw Error(`icon`);
              let r = await n.blob();
              return await new Promise((e, t) => {
                let n = new FileReader();
                ((n.onload = () => e(n.result)),
                  (n.onerror = t),
                  n.readAsDataURL(r));
              });
            }),
          );
          return [
            e,
            {
              w: t,
              h: n,
              b: r,
              a: i,
            },
          ];
        } catch {
          return [e, null];
        }
      }),
    ),
  );
function tintGift(e, t) {
  let n = giftSources[e],
    r = /^#?([0-9a-f]{6})$/i.exec(String(t ?? ``).trim());
  if (!n || !r) return null;
  let i = e + r[1];
  if (giftCache.has(i)) return giftCache.get(i);
  let a = [0, 2, 4].map((e) =>
      (parseInt(r[1].slice(e, e + 2), 16) / 255).toFixed(3),
    ),
    o = [`R`, `G`, `B`]
      .map((e, t) => `<feFunc${e} type="table" tableValues="0 ${a[t]} 1"/>`)
      .join(``),
    s = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${n.w}" height="${n.h}" viewBox="0 0 ${n.w} ${n.h}"><filter id="t" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB"><feComponentTransfer>${o}</feComponentTransfer></filter><image width="${n.w}" height="${n.h}" xlink:href="${n.b}"/><image width="${n.w}" height="${n.h}" xlink:href="${n.a}" filter="url(#t)"/></svg>`,
    c = `data:image/svg+xml;charset=utf-8,` + encodeURIComponent(s);
  return (giftCache.set(i, c), c);
}
export {
  stripScale,
  loadProp,
  coverBounds,
  coverLabels,
  propTypes,
  coverColors,
  fonts,
  sideKey,
  coverOutputs,
  renderText,
  fontKeys,
  coverProps,
  wideSize,
  cachedProp,
  coverSizes,
  coverTheme,
  giftImage,
  visibleSides,
  newId,
  mobileScale,
  fieldSide,
  newProp,
  propLayout,
  formatText,
  plainText,
  giftOptions,
  numericValue,
  radiusDefaults,
  promoBlockHeight,
  themes,
  palette,
  inheritStyle,
  normalizeBlock,
  createBlock,
  highlights,
  tallSize,
  propKeys,
  blockContext,
  contrastColor,
  blockTypes,
  classModes,
  blockColors,
  parseText,
  directions,
  modeKeys,
  gradients,
  blockBackground,
  parseProject,
  coverThemes,
  promoText,
  promoLines,
  coverVariants,
};
