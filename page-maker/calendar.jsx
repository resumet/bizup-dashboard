var qt = [
    [`2026-06-03`, `지방선거일`],
    [`2028-04-12`, `국회의원선거일`],
  ],
  Jt = [
    [3, 1, 0, `삼일절`],
    [5, 1, 2026, `노동절`],
    [5, 5, 0, `어린이날`],
    [7, 17, 2026, `제헌절`],
    [8, 15, 0, `광복절`],
    [10, 3, 0, `개천절`],
    [10, 9, 0, `한글날`],
    [12, 25, 0, `성탄절`],
  ],
  Yt = new Map(),
  Xt = (e) =>
    `${e.getFullYear()}-${String(e.getMonth() + 1).padStart(2, `0`)}-${String(e.getDate()).padStart(2, `0`)}`;
function holidays(e) {
  let t = Yt.get(e);
  if (t) return t;
  let n = (t, n) => new Date(e, t - 1, n, 12),
    r = [
      {
        at: n(1, 1),
        name: `신정`,
        rule: `none`,
      },
      {
        at: n(6, 6),
        name: `현충일`,
        rule: `none`,
      },
    ];
  for (let [t, i, a, o] of Jt)
    e >= a &&
      r.push({
        at: n(t, i),
        name: o,
        rule: `day`,
      });
  let i = new Intl.DateTimeFormat(`en-u-ca-dangi`, {
    month: `numeric`,
    day: `numeric`,
  });
  if (i.resolvedOptions().calendar === `dangi`)
    for (let t = 1; t <= 366; t++) {
      let a = n(1, t);
      if (a.getFullYear() !== e) break;
      let o = Object.fromEntries(
          i.formatToParts(a).map((e) => [e.type, e.value]),
        ),
        s = o.month + `/` + o.day;
      if (
        (s === `4/8` &&
          r.push({
            at: a,
            name: `부처님오신날`,
            rule: `day`,
          }),
        s === `1/1` || s === `8/15`)
      )
        for (let e of [t - 1, t, t + 1])
          r.push({
            at: n(1, e),
            name: s === `1/1` ? `설날 연휴` : `추석 연휴`,
            rule: `moon`,
          });
    }
  let a = new Map(qt.filter(([t]) => t.startsWith(e + `-`)));
  for (let e of r)
    a.set(Xt(e.at), [a.get(Xt(e.at)), e.name].filter(Boolean).join(`·`));
  for (let e of [...new Set(r.map((e) => Xt(e.at)))].sort()) {
    let t = r.filter((t) => Xt(t.at) === e),
      n = t[0].at.getDay();
    if (
      !t.some(
        (e) =>
          e.rule !== `none` &&
          (n === 0 || (n === 6 && e.rule === `day`) || t.length > 1),
      )
    )
      continue;
    let i = new Date(t[0].at);
    do i.setDate(i.getDate() + 1);
    while (i.getDay() % 6 == 0 || a.has(Xt(i)));
    a.set(
      Xt(i),
      t
        .filter((e) => e.rule !== `none`)
        .map((e) => e.name.replace(` 연휴`, ``))
        .join(`·`) + ` 대체`,
    );
  }
  return (Yt.set(e, a), a);
}
function calendarDays(e, t) {
  let n = [];
  for (let r = 1; r <= new Date(e, t, 0).getDate(); r++) {
    let i = holidays(e).get(Xt(new Date(e, t - 1, r, 12))),
      a = n.at(-1);
    i &&
      (a?.name === i && a.to === r - 1
        ? (a.to = r)
        : n.push({
            name: i,
            from: r,
            to: r,
          }));
  }
  return n.map(
    ({ name: e, from: n, to: r }) =>
      `${t}월 ${n}일${r > n ? `~${r}일` : ``} ${e}${e.endsWith(`연휴`) ? `` : ` 휴일`}`,
  );
}
var $t = (e, t, n) => holidays(e).has(Xt(new Date(e, t - 1, n, 12)));
export { $t, calendarDays };
