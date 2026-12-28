import { cleanBullets, classSources, prependCurriculum } from "./course-import.mjs";
import {
  React,
  preload,
  coverLabels,
  propTypes,
  coverColors,
  fonts,
  fontKeys,
  coverProps,
  coverTheme,
  giftImage,
  visibleSides,
  fieldSide,
  newProp,
  propLayout,
  formatText,
  plainText,
  giftOptions,
  numericValue,
  radiusDefaults,
  themes,
  palette,
  propKeys,
  contrastColor,
  blockTypes,
  classModes,
  blockColors,
  parseText,
  directions,
  gradients,
  coverThemes,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Film,
  Highlighter,
  Link2Off,
  Link2,
  Plus,
  Trash,
  Upload,
} from "./runtime.jsx";
import { Book } from "./books.jsx";
import { isAnimated } from "./motion.jsx";
import { Gift } from "./blocks.jsx";
import { optimizeImage } from "./downloads.jsx";
function IconButton({ label, onClick, disabled, children }) {
  return (
    <button
      type={`button`}
      className={`icon`}
      title={label}
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  );
}
function moveItem(e, t, n) {
  let r = [...e];
  return (r.splice(n, 0, ...r.splice(t, 1)), r);
}
function TextInput({ f: field, value, onChange }) {
  let r = React.useId(),
    i = React.useRef(null),
    a = (r) => {
      let a = i.current;
      if (!value.trim()) {
        a.focus();
        return;
      }
      let o = formatText(
        value,
        a.selectionStart ?? 0,
        a.selectionEnd ?? 0,
        r,
        !!field.rich,
      );
      (onChange(o.text),
        requestAnimationFrame(() => {
          (a.focus(), a.setSelectionRange(o.start, o.end));
        }));
    },
    o = (e) => e.preventDefault(),
    s = {
      id: r,
      value: value,
      ref: (e) => {
        i.current = e;
      },
      onChange: (e) => onChange(field.key === "bullets" && e.nativeEvent.inputType === "insertFromPaste"
        ? cleanBullets(e.target.value) : e.target.value),
      onBlur: () => {
        if (field.key === "bullets" && cleanBullets(value) !== value) onChange(cleanBullets(value));
      },
    };
  return (
    <div className={`field`}>
      <div className={`field-head`}>
        <label htmlFor={r}>{field.label}</label>
        {!field.plain && (
          <span className={`formats`}>
            {fontKeys.map((e) => (
              <button
                type={`button`}
                className={`mini f-` + e}
                aria-label={fonts[e].family + ` 글꼴`}
                title={`선택한 글자를 ${fonts[e].family} 글꼴로 바꿉니다. 선택하지 않으면 전체에 적용됩니다.`}
                onMouseDown={o}
                onClick={() => a(e)}
                key={e}
              >
                {fonts[e].label}
              </button>
            ))}
            {field.rich && (
              <button
                type={`button`}
                className={`mini`}
                title={`선택한 글자를 강조색으로 바꿉니다. 선택하지 않으면 전체에 적용됩니다.`}
                onMouseDown={o}
                onClick={() => a(`hl`)}
              >
                <Highlighter size={13} />
                {`강조`}
              </button>
            )}
          </span>
        )}
      </div>
      {field.kind === `area` ? (
        <textarea
          {...s}
          rows={Math.min(
            9,
            Math.max(
              2,
              value.split(`
`).length,
            ),
          )}
        />
      ) : (
        <input {...s} />
      )}
      {!field.plain && parseText(value, !!field.rich).some((e) => e.font) && (
        <p className={`hint`}>
          {`{ }`}
          {`는 글꼴 표시이며 완성 페이지에는 나오지 않습니다.`}
        </p>
      )}
      {field.hint && <p className={`hint`}>{field.hint}</p>}
    </div>
  );
}
function RangeInput({ f: field, value, onChange }) {
  return (
    <label className={`range`}>
      {field.label}
      <input
        type={`range`}
        min={field.min}
        max={field.max}
        step={field.step}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <output>{value}</output>
      {field.hint && <small>{field.hint}</small>}
    </label>
  );
}
function Toggle({ on, what, onClick }) {
  return (
    <button
      type={`button`}
      className={`icon link`}
      aria-pressed={on}
      aria-label={what + ` 함께 조절`}
      title={
        on
          ? `연결됨: 두 여백이 함께 바뀝니다. 누르면 따로 조절합니다.`
          : `누르면 두 여백을 같은 값으로 맞추고 함께 조절합니다.`
      }
      onClick={onClick}
    >
      {on ? <Link2 size={17} /> : <Link2Off size={17} />}
    </button>
  );
}
function PairedFields({ f: field, data, onChange }) {
  let [r, i] = field.fields,
    a = data[field.key] !== `off`,
    o = numericValue(data[r.key], r.value);
  return (
    <div className={`field`}>
      <div className={`field-head`}>
        <span>{field.label}</span>
      </div>
      <div className={`pads`}>
        <div>
          <RangeInput
            f={r}
            value={o}
            onChange={(e) =>
              onChange(
                a
                  ? {
                      [r.key]: e,
                      [i.key]: e,
                    }
                  : {
                      [r.key]: e,
                    },
              )
            }
          />
          <RangeInput
            f={i}
            value={a ? o : numericValue(data[i.key], i.value)}
            onChange={(e) =>
              onChange(
                a
                  ? {
                      [r.key]: e,
                      [i.key]: e,
                    }
                  : {
                      [i.key]: e,
                    },
              )
            }
          />
        </div>
        <Toggle
          on={a}
          what={field.label}
          onClick={() =>
            onChange({
              [field.key]: a ? `off` : `on`,
              [r.key]: String(o),
              [i.key]: String(o),
            })
          }
        />
      </div>
    </div>
  );
}
function ChoiceInput({ f: field, value, onChange }) {
  return (
    <div className={`field`}>
      <div className={`field-head`}>
        <span>{field.label}</span>
      </div>
      <div
        className={
          `seg` +
          (field.options[0][2]
            ? ` colors`
            : field.options.length > 5
              ? ` many`
              : ``)
        }
        role={`group`}
        aria-label={field.label}
      >
        {field.options.map(([e, r, i]) => (
          <button
            type={`button`}
            aria-pressed={value === e}
            onClick={() => onChange(e)}
            key={e}
          >
            {i && (
              <i
                style={{
                  background: i,
                }}
              />
            )}
            {r}
          </button>
        ))}
      </div>
      {field.hint && <p className={`hint`}>{field.hint}</p>}
    </div>
  );
}
function ImageInput({ f: field, value, accent, onChange, onSwap }) {
  let [a, o] = React.useState(``),
    [s, c] = React.useState(``),
    l = React.useRef(null),
    u = React.useRef(onChange);
  React.useEffect(() => {
    u.current = onChange;
  });
  let d = async (t) => {
      if (t) {
        c(``);
        try {
          let n = await optimizeImage(t);
          (u.current(n), field.photo && f(n));
        } catch (e) {
          c(e.message);
        }
      }
    },
    f = async (e) => {
      (c(``), o(`배경 제거 준비 중`));
      try {
        onSwap?.(
          e,
          await (
            await preload(
              async () => {
                let { cutout: e } = await import(`./cutout-BmTMsrK8.js`);
                return {
                  cutout: e,
                };
              },
              ["./cutout-BmTMsrK8.js", "./preload-helper-DUTjbZNf.js"],
              import.meta.url,
            )
          ).cutout(e, o),
        );
      } catch (e) {
        (console.error(e),
          c(
            `배경을 지우지 못했습니다. 인물이 크게 나온 사진인지 확인하고 다시 눌러주세요. (${e.message || e})`,
          ));
      }
      o(``);
    };
  return (
    <div className={`field`}>
      <div className={`field-head`}>
        <span>{field.label}</span>
      </div>
      <div className={`image-row arts`}>
        {!field.photo &&
          giftOptions.map(([e, i]) => (
            <button
              type={`button`}
              className={`thumb`}
              title={i}
              aria-label={i + ` 그림`}
              aria-pressed={value === `builtin:` + e}
              onClick={() => onChange(`builtin:` + e)}
              key={e}
            >
              <img src={giftImage(e, accent)} alt={``} />
            </button>
          ))}
        {value.startsWith(`data:`) && (
          <span className={`thumb current`}>
            <img src={value} alt={`올린 이미지`} />
          </span>
        )}
      </div>
      <div
        className={`image-row`}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          (e.preventDefault(), d(e.dataTransfer.files[0]));
        }}
      >
        <button
          type={`button`}
          className={`btn`}
          onClick={() => l.current.click()}
        >
          <Upload size={15} />
          {field.photo ? `사진 올리기` : `이미지 올리기`}
        </button>
        {field.photo && value && (
          <button
            type={`button`}
            className={`btn`}
            disabled={!!a}
            onClick={() => void f(value)}
          >{`배경 제거`}</button>
        )}
        {value && (
          <button
            type={`button`}
            className={`btn`}
            onClick={() => onChange(``)}
          >{`이미지 빼기`}</button>
        )}
      </div>
      <input
        ref={l}
        type={`file`}
        accept={`image/*`}
        hidden={true}
        onChange={(e) => {
          (d(e.target.files?.[0]), (e.target.value = ``));
        }}
      />
      {a && (
        <p className={`hint`} role={`status`}>
          {a}
        </p>
      )}
      {field.photo && !a && (
        <p
          className={`hint`}
        >{`사진을 올리면 배경을 자동으로 지웁니다. 원래 사진이 필요하면 실행 취소를 누르세요. 사진은 이 브라우저 밖으로 나가지 않습니다.`}</p>
      )}
      {s && (
        <p className={`error`} role={`alert`}>
          {s}
        </p>
      )}
    </div>
  );
}
function Field({ f: field, value, font, title, accent, onChange }) {
  return (
    <div className={`field`}>
      <div className={`field-head`}>
        <span>{field.label}</span>
        {value && (
          <button
            type={`button`}
            className={`mini`}
            onClick={() => onChange(``)}
          >{`사용 안 함`}</button>
        )}
      </div>
      <div className={`books`} role={`group`} aria-label={field.label}>
        {gradients.map(([e, o]) => (
          <button
            type={`button`}
            aria-pressed={value === e}
            onClick={() => onChange(e)}
            key={e}
          >
            <span
              className={`book-mini`}
              aria-hidden={true}
              style={{
                "--accent": accent,
              }}
            >
              <Book
                kind={e}
                font={font}
                title={title}
                no={`혜택`}
                brand={``}
                height={320}
              />
            </span>
            {o}
          </button>
        ))}
      </div>
      {field.hint && <p className={`hint`}>{field.hint}</p>}
    </div>
  );
}
function BenefitHighlight({ field, item, set, onMarkAll }) {
  const [key, select] = React.useState("mark");
  const label = key === "mark" ? "첫 줄" : "두 번째 줄";
  return <div className="field">
    <div className="field-head"><span>형광색</span></div>
    <div className="seg" role="group" aria-label="형광색 적용 줄">
      <button type="button" aria-pressed={key === "mark"} onClick={()=>select("mark")}>첫 줄</button>
      <button type="button" aria-pressed={key === "mark2"} onClick={()=>select("mark2")}>두 번째 줄</button>
    </div>
    <ChoiceInput f={{...field,label:label+" 형광색"}} value={item[key] ?? ""} onChange={color=>set(key,color)} />
    <button type="button" className="btn wide after" onClick={()=>onMarkAll(item[key] ?? "",key)}>
      {label} 형광색을 모든 혜택에 적용
    </button>
  </div>;
}
function ItemList({ f: field, value, onChange, onMarkAll, colors, accent, sources = [] }) {
  let [o, s] = React.useState(0),
    c = field.fields.length === 1;
  return (
    <div className={`field`}>
      <div className={`field-head`}>
        <span>
          {field.label}
          {` `}
          {value.length}
          {`개`}
        </span>
      </div>
      {sources.map(source => (
        <button type="button" className="btn wide" key={source.id}
          onClick={() => {
            onChange(prependCurriculum(source.items, value));
            s(-1);
          }}>
          <Plus size={15} />
          {plainText(source.name)}에서 {source.items.length.toLocaleString("ko-KR")}개 회차 가져오기
        </button>
      ))}
      {sources.length > 0 && <p className="hint">가져온 회차는 기존 회차 앞에 추가됩니다.</p>}
      <div className={`items`}>
        {value.map((l, u) => (
          <div className={`item`} key={u}>
            <div className={`item-head`}>
              {c ? (
                <div className={`item-title`}>
                  <span>{u + 1}</span>
                  {field.itemName}
                </div>
              ) : (
                <button
                  type={`button`}
                  className={`item-title`}
                  aria-expanded={o === u}
                  onClick={() => s(o === u ? -1 : u)}
                >
                  <span>{u + 1}</span>
                  {(l[field.titleKey] || field.itemName)
                    .split(
                      `
`,
                    )
                    .map(plainText)
                    .join(` `)}
                </button>
              )}
              <IconButton
                label={`위로`}
                disabled={u === 0}
                onClick={() => {
                  (onChange(moveItem(value, u, u - 1)),
                    s(o === u ? u - 1 : o === u - 1 ? u : o));
                }}
              >
                <ChevronUp size={15} />
              </IconButton>
              <IconButton
                label={`아래로`}
                disabled={u === value.length - 1}
                onClick={() => {
                  (onChange(moveItem(value, u, u + 1)),
                    s(o === u ? u + 1 : o === u + 1 ? u : o));
                }}
              >
                <ChevronDown size={15} />
              </IconButton>
              <IconButton
                label={`복제`}
                onClick={() => {
                  (onChange(
                    value.toSpliced(u + 1, 0, {
                      ...l,
                    }),
                  ),
                    s(u + 1));
                }}
              >
                <Copy size={14} />
              </IconButton>
              <IconButton
                label={`삭제`}
                onClick={() => {
                  (onChange(value.toSpliced(u, 1)),
                    s(o === u ? -1 : o > u ? o - 1 : o));
                }}
              >
                <Trash size={14} />
              </IconButton>
            </div>
            {(c || o === u) && (
              <div className={`item-body`}>
                {field.fields.map((e) => {
                  let o = (r) =>
                    onChange(
                      value.with(u, {
                        ...l,
                        [e.key]: r,
                      }),
                    );
                  if (
                    (e.key === `mockup` && l.format !== `pdf`) ||
                    (e.kind === `image` && l.format === `pdf` && l.mockup)
                  )
                    return null;
                  if (e.key === "mark2") return null;
                  if (e.key === "mark") return <BenefitHighlight key={e.key} field={e} item={l}
                    set={(key,color)=>onChange(value.with(u,{...l,[key]:color}))} onMarkAll={onMarkAll} />;
                  if (e.key === `mockup`)
                    return (
                      <Field
                        f={e}
                        value={l.mockup ?? ``}
                        font={l.mockupFont ?? ``}
                        title={l.title}
                        accent={accent}
                        onChange={o}
                        key={e.key}
                      />
                    );
                  if (
                    e.key === `mockupFont` &&
                    !(l.format === `pdf` && l.mockup)
                  )
                    return null;
                  if (e.kind === `image`)
                    return (
                      <ImageInput
                        f={e}
                        value={l[e.key] ?? ``}
                        accent={accent}
                        onChange={o}
                        key={e.key}
                      />
                    );
                  let ItemField = e.kind === `select` ? ChoiceInput : TextInput,
                    c =
                      e.key === `mode`
                        ? {
                            ...e,
                            options: e.options.map(([e, t], n) => [
                              e,
                              t,
                              colors[n],
                            ]),
                          }
                        : e;
                  return (
                    <React.Fragment key={e.key}>
                      <ItemField f={c} value={l[e.key] ?? ``} onChange={o} />
                      {e.key === `mockupFont` && (
                        <button
                          type={`button`}
                          className={`btn wide after`}
                          onClick={() =>
                            onMarkAll(l.mockup, `mockup`, l.mockupFont ?? ``)
                          }
                        >{`이 표지와 글꼴을 모든 PDF 혜택에 적용`}</button>
                      )}
                    </React.Fragment>
                  );
                })}
              </div>
            )}
          </div>
        ))}
      </div>
      <button
        type={`button`}
        className={`btn wide`}
        onClick={() => {
          (onChange([
            ...value,
            {
              ...field.blank,
            },
          ]),
            s(value.length));
        }}
      >
        <Plus size={15} />
        {field.itemName}
        {` 추가`}
      </button>
    </div>
  );
}
function ColorInput({ value, colors, onChange }) {
  let [r, i] = React.useState(1);
  return (
    <div className={`field`}>
      <div className={`field-head`}>
        <span>{`달력`}</span>
      </div>
      <div className={`seg colors`} role={`group`} aria-label={`표시할 색`}>
        {[1, 2, 3, 4, 5, 6].map((e) => (
          <button
            type={`button`}
            aria-pressed={r === e}
            onClick={() => i(e)}
            key={e}
          >
            <i
              style={{
                background: colors[e - 1],
              }}
            />
            {classModes[e - 1]?.[1] ?? "여러 수업"}
          </button>
        ))}
      </div>
      <p
        className={`hint`}
      >{`수업 방식을 고르고 수업일을 누르세요. 색은 같은 섹션의 커리큘럼과 같습니다. 다시 누르면 지워집니다.`}</p>
      {value.map((i, a) => {
        let o = (t) =>
          onChange(
            value.with(a, {
              ...i,
              ...t,
            }),
          );
        return (
          <div className={`month`} key={a}>
            <div className={`item-head`}>
              <input
                type={`month`}
                aria-label={`연월`}
                min={`2000-01`}
                max={`2100-12`}
                value={`${i.year}-${String(i.month).padStart(2, `0`)}`}
                onChange={(e) => {
                  let [t, n] = e.target.value.split(`-`).map(Number);
                  t >= 2e3 &&
                    t <= 2100 &&
                    n &&
                    o({
                      year: t,
                      month: n,
                      marks: {},
                    });
                }}
              />
              <IconButton
                label={`달력 삭제`}
                onClick={() => onChange(value.toSpliced(a, 1))}
              >
                <Trash size={14} />
              </IconButton>
            </div>
            <div className={`days`}>
              {[`일`, `월`, `화`, `수`, `목`, `금`, `토`].map((e) => (
                <small key={e}>{e}</small>
              ))}
              {Array.from(
                {
                  length: new Date(i.year, i.month - 1, 1).getDay(),
                },
                (e, t) => (
                  <span key={t} />
                ),
              )}
              {Array.from(
                {
                  length: new Date(i.year, i.month, 0).getDate(),
                },
                (e, n) => {
                  let a = n + 1,
                    s = i.marks[a];
                  return (
                    <button
                      type={`button`}
                      aria-label={`${i.month}월 ${a}일`}
                      aria-pressed={!!s}
                      style={
                        s
                          ? {
                              background: colors[s - 1],
                              color: `#fff`,
                            }
                          : void 0
                      }
                      onClick={() => {
                        let e = {
                          ...i.marks,
                        };
                        (s === r ? delete e[a] : (e[a] = r),
                          o({
                            marks: e,
                          }));
                      }}
                      key={`d` + a}
                    >
                      {a}
                    </button>
                  );
                },
              )}
            </div>
          </div>
        );
      })}
      <button
        type={`button`}
        className={`btn wide`}
        onClick={() => {
          let t = value.at(-1),
            r = t ? new Date(t.year, t.month, 1) : new Date();
          onChange([
            ...value,
            {
              year: r.getFullYear(),
              month: r.getMonth() + 1,
              marks: {},
            },
          ]);
        }}
      >
        <Plus size={15} />
        {`다음 달 추가`}
      </button>
    </div>
  );
}
function Options({ value, onChange }) {
  return (
    <div className={`field`}>
      <div className={`field-head`}>
        <span>{`배경색`}</span>
      </div>
      <div className={`swatches`} role={`group`} aria-label={`배경색`}>
        {Object.entries(coverThemes).map(([n, r]) => (
          <button
            type={`button`}
            aria-pressed={value === n}
            onClick={() => onChange(n)}
            key={n}
          >
            <i
              style={{
                background: `linear-gradient(${r.top}, ${r.bottom})`,
                boxShadow: `inset 0 0 0 1px #0002`,
              }}
            >
              <b
                style={{
                  background: r.accent,
                }}
              />
            </i>
            {r.name}
          </button>
        ))}
      </div>
    </div>
  );
}
function PropEditor({ block, side, onChange }) {
  let r = coverProps(block),
    i = coverColors(block),
    [c, l] = React.useState(``),
    u = (e) => {
      r.some((t) => t.kind === e)
        ? onChange(r.filter((t) => t.kind !== e))
        : (onChange(
            propTypes[e].flat ? [newProp(e), ...r] : [...r, newProp(e)],
          ),
          l(propTypes[e].flat ? `` : e));
    };
  return (
    <div className={`field`}>
      <div className={`field-head`}>
        <span>{`배경 그림`}</span>
        {r.length > 0 && (
          <button
            type={`button`}
            className={`mini`}
            onClick={() => onChange([])}
          >{`모두 빼기`}</button>
        )}
      </div>
      <div className={`props`} role={`group`} aria-label={`배경 그림`}>
        {Object.entries(propTypes).map(([e, t]) => (
          <button
            type={`button`}
            aria-pressed={r.some((t) => t.kind === e)}
            onClick={() => u(e)}
            key={e}
          >
            <span
              style={{
                background: `linear-gradient(${i.top}, ${i.bottom})`,
              }}
            >
              <Gift kind={e} color={i.prop} ink={i.ink} />
            </span>
            {t.name}
          </button>
        ))}
      </div>
      <p
        className={`hint`}
      >{`여러 개를 함께 켤 수 있습니다. 색은 배경색과 강조색을 따릅니다.`}</p>
      {r.some((e) => !propTypes[e.kind].flat) && (
        <div className={`items after-hint`}>
          {r.map(
            (i, s) =>
              !propTypes[i.kind].flat && (
                <div className={`item`} key={i.kind}>
                  <div className={`item-head`}>
                    <button
                      type={`button`}
                      className={`item-title`}
                      aria-expanded={c === i.kind}
                      onClick={() => l(c === i.kind ? `` : i.kind)}
                    >
                      {propTypes[i.kind].name}
                      {` 위치와 크기`}
                      {visibleSides(block).length > 1
                        ? ` (${coverLabels[side]})`
                        : ``}
                    </button>
                    <IconButton
                      label={`한 칸 앞으로`}
                      disabled={s === r.length - 1}
                      onClick={() => onChange(moveItem(r, s, s + 1))}
                    >
                      <ChevronUp size={15} />
                    </IconButton>
                    <IconButton
                      label={`한 칸 뒤로`}
                      disabled={s === 0}
                      onClick={() => onChange(moveItem(r, s, s - 1))}
                    >
                      <ChevronDown size={15} />
                    </IconButton>
                  </div>
                  {c === i.kind && (
                    <div className={`item-body`}>
                      {[
                        [`좌우`, 0, 100],
                        [`상하`, 0, 100],
                        [
                          `크기`,
                          side === `strip` ? 3 : 8,
                          side === `tall` ? 200 : side === `strip` ? 150 : 120,
                        ],
                      ].map(([e, a, o], c) => {
                        let l = propKeys[side][c];
                        return (
                          <RangeInput
                            f={{
                              key: l,
                              label: e,
                              kind: `range`,
                              min: a,
                              max: o,
                            }}
                            value={propLayout(i, side)[c]}
                            onChange={(e) =>
                              onChange(
                                r.with(s, {
                                  ...i,
                                  [l]: e,
                                }),
                              )
                            }
                            key={l}
                          />
                        );
                      })}
                      <button
                        type={`button`}
                        className={`mini`}
                        onClick={() =>
                          onChange(
                            r.with(s, {
                              ...i,
                              ...Object.fromEntries(
                                propKeys[side].map((e) => [e, ``]),
                              ),
                            }),
                          )
                        }
                      >{`처음 자리로`}</button>
                    </div>
                  )}
                </div>
              ),
          )}
        </div>
      )}
    </div>
  );
}
function BlockSettings({
  blocks = [],
  onCover: onCover,
  block: block,
  onChange: onChange,
  onThemeSection,
  onGif,
  bulk,
  onBulk,
  onMarkAll,
  above,
  palette: u,
  onSwap,
}) {
  let definition = blockTypes[block.type],
    p = themes[block.theme],
    accent =
      block.accent ||
      (block.type === `cover` ? coverTheme(block).accent : p.accent),
    h = isAnimated(block),
    g = radiusDefaults[block.type],
    v = block.radius ?? g?.value ?? 0,
    [b, x] = React.useState(`wide`),
    C = block.type === `cover` ? visibleSides(block) : [],
    w = C.length > 1,
    T = C.includes(b) ? b : `wide`,
    E = (e, r) =>
      onChange({
        ...block,
        data: {
          ...block.data,
          [e]: r,
        },
      });
  return (
    <div className={`form`}>
      <h2>{definition.name}</h2>
      {h !== `none` && (
        <button type={`button`} className={`btn wide gif`} onClick={onGif}>
          <Film size={15} />
          {`이 섹션을 GIF로 저장`}
        </button>
      )}
      {block.type === `cover` && (
        <React.Fragment>
          <button type={`button`} className={`btn wide gif`} onClick={onCover}>
            <Download size={15} />
            {`대표이미지 저장`}
          </button>
          {w && (
            <div className={`field`}>
              <div className={`field-head`}>
                <span>{`크기와 위치를 맞출 이미지`}</span>
              </div>
              <div
                className={`seg`}
                role={`group`}
                aria-label={`크기와 위치를 맞출 이미지`}
              >
                {C.map((e) => (
                  <button
                    type={`button`}
                    aria-pressed={T === e}
                    onClick={() => x(e)}
                    key={e}
                  >
                    {coverLabels[e]}
                  </button>
                ))}
              </div>
              <p
                className={`hint`}
              >{`문구, 사진, 색은 모든 이미지에 함께 적용되고, 크기와 위치는 따로 맞춥니다.`}</p>
            </div>
          )}
        </React.Fragment>
      )}
      {definition.fields.map((e) => {
        if (block.type === `cover`) {
          let n = block.data.audience;
          if (
            e.key === `premium`
              ? !n
              : [`label`, `time`, `live`].includes(e.key) && n === `paid`
          )
            return null;
          if (e.kind === `range` && e.key !== `propsOpacity`) {
            if (fieldSide(e.key) !== T) return null;
            w &&
              (e = {
                ...e,
                label: `${e.label} (${coverLabels[T]})`,
              });
          }
        }
        if (block.type === `cover` && e.key === `bg`)
          return (
            <Options
              value={block.data.bg}
              onChange={(e) =>
                onChange({
                  ...block,
                  accent: ``,
                  data: {
                    ...block.data,
                    bg: e,
                  },
                })
              }
              key={e.key}
            />
          );
        if (block.type === `cover` && e.key === `props`)
          return (
            <PropEditor
              side={T}
              block={block}
              onChange={(t) => E(e.key, t)}
              key={e.key}
            />
          );
        let r = block.data[e.key];
        if (
          e.key.startsWith(`mockup`) &&
          !block.data.items.some((e) => e.format === `pdf` && e.mockup)
        )
          return null;
        if (e.kind === `image`)
          return (
            <ImageInput
              f={e}
              value={r ?? ``}
              accent={accent}
              onChange={(t) => E(e.key, t)}
              onSwap={(n, r) => onSwap(block.id, e.key, n, r)}
              key={e.key}
            />
          );
        if (e.kind === `items`)
          return (
            <ItemList
              sources={block.type === "curriculum" && e.key === "items" ? classSources(blocks, block) : undefined}
              f={e}
              value={r ?? []}
              onChange={(t) => E(e.key, t)}
              accent={accent}
              onMarkAll={onMarkAll}
              colors={palette(block.theme, accent)}
              key={e.key}
            />
          );
        if (block.type === "calendar" && e.key === "legend1") {
          const sources = classSources(blocks, block);
          return <React.Fragment key={e.key}>
            {sources.map(source => (
              <button type="button" className="btn wide" key={source.id}
                onClick={() => onChange({...block, data:{...block.data, ...source.descriptions}})}>
                {plainText(source.name)} 수업 설명 가져오기
              </button>
            ))}
            {sources.length > 0 && <p className="hint">수업일은 유지하고 빈칸을 포함한 설명 6개를 교체합니다.</p>}
            <TextInput f={e} value={r ?? ""} onChange={t => E(e.key, t)} />
          </React.Fragment>;
        }
        if (e.kind === `months`)
          return (
            <ColorInput
              value={r ?? []}
              colors={u.split(`,`)}
              onChange={(t) => E(e.key, t)}
              key={e.key}
            />
          );
        if (e.kind === `range`)
          return (
            <RangeInput
              f={e}
              value={numericValue(r, e.value)}
              onChange={(t) => E(e.key, t)}
              key={e.key}
            />
          );
        if (e.kind === `pair`)
          return (
            <PairedFields
              f={e}
              data={block.data}
              onChange={(e) =>
                onChange({
                  ...block,
                  data: {
                    ...block.data,
                    ...e,
                  },
                })
              }
              key={e.key}
            />
          );
        if (e.key === `motion`) {
          let n = block.data.image ?? ``;
          return (
            (block.type === `image` ? n.startsWith(`builtin:`) : !!n) && (
              <ChoiceInput
                f={e}
                value={h}
                onChange={(t) => E(e.key, t)}
                key={e.key}
              />
            )
          );
        }
        return e.kind === `select` ? (
          <ChoiceInput
            f={e}
            value={r ?? ``}
            onChange={(t) => E(e.key, t)}
            key={e.key}
          />
        ) : (
          <TextInput
            f={e}
            value={r ?? ``}
            onChange={(t) => E(e.key, t)}
            key={e.key}
          />
        );
      })}
      {g && (
        <React.Fragment>
          <h3>
            {g.name}
            {` 모서리`}
          </h3>
          <div className={`seg`} role={`group`} aria-label={`모서리 모양`}>
            {[
              [0, `각지게`],
              [14, `살짝 둥글게`],
              [50, `완전 둥글게`],
            ].map(([e, r]) => (
              <button
                type={`button`}
                aria-pressed={v === e}
                onClick={() =>
                  onChange({
                    ...block,
                    radius: e,
                  })
                }
                key={e}
              >
                {r}
              </button>
            ))}
          </div>
          <label className={`range`}>
            {`둥글기`}
            <input
              type={`range`}
              min={`0`}
              max={50}
              value={v}
              onChange={(e) =>
                onChange({
                  ...block,
                  radius: +e.target.value,
                })
              }
            />
            <output>{v}</output>
          </label>
        </React.Fragment>
      )}
      {(block.type === `benefits` || block.type === `curriculum`) && (
        <div className={`bulk`}>
          <button
            type={`button`}
            className={`btn wide`}
            disabled={bulk !== `differ`}
            onClick={onBulk}
          >
            {`이 설정을 다른 `}
            {definition.name}
            {` 블록에도 적용`}
          </button>
          <p className={`hint`}>
            {bulk === `none`
              ? `페이지에 다른 ${definition.name} 블록이 없습니다.`
              : bulk === `same`
                ? `모든 ${definition.name} 블록의 설정이 같습니다.`
                : (block.type === `benefits`
                    ? `글꼴과 크기, 자간과 간격, 카드 여백, 그림자, 번호표 모서리를 옮깁니다.`
                    : `제목과 내용의 글꼴, 크기, 자간, 주차·일시 모서리를 옮깁니다.`) +
                  ` 내용과 색은 그대로입니다.`}
          </p>
        </div>
      )}
      <h3>{block.type === `cover` ? `강조색` : `색과 여백`}</h3>
      {block.type !== `cover` && (
        <div className={`field`}>
          <div className={`swatches`}>
            {Object.keys(themes).map((e) => (
              <button
                type={`button`}
                aria-pressed={block.theme === e}
                onClick={() =>
                  onChange({
                    ...block,
                    theme: e,
                    accent: ``,
                    ...(block.grad
                      ? {
                          grad: {
                            ...block.grad,
                            from: ``,
                            to: ``,
                          },
                        }
                      : {}),
                  })
                }
                key={e}
              >
                <i
                  style={{
                    background: themes[e].bg,
                  }}
                >
                  <b
                    style={{
                      background: themes[e].accent,
                    }}
                  />
                </i>
                {themes[e].name}
              </button>
            ))}
          </div>
          <button
            type={`button`}
            className={`btn wide`}
            onClick={onThemeSection}
          >{`이 섹션 전체에 적용`}</button>
        </div>
      )}
      <div className={`field inline`}>
        <label>
          {`강조색 `}
          <input
            type={`color`}
            value={accent}
            onChange={(e) =>
              onChange({
                ...block,
                accent: e.target.value,
              })
            }
          />
        </label>
        {block.accent && (
          <button
            type={`button`}
            className={`mini`}
            onClick={() =>
              onChange({
                ...block,
                accent: ``,
              })
            }
          >{`기본색으로`}</button>
        )}
      </div>
      {block.type !== `cover` && (
        <React.Fragment>
          <div className={`field`}>
            <div className={`field-head`}>
              <span>{`배경 그라데이션`}</span>
              {block.grad && (
                <button
                  type={`button`}
                  className={`mini`}
                  onClick={() =>
                    onChange({
                      ...block,
                      grad: void 0,
                    })
                  }
                >{`사용 안 함`}</button>
              )}
            </div>
            <div
              className={`seg two`}
              role={`group`}
              aria-label={`배경 그라데이션 방향`}
            >
              {directions.map(([e, r]) => (
                <button
                  type={`button`}
                  aria-pressed={block.grad?.dir === e}
                  onClick={() =>
                    onChange({
                      ...block,
                      grad: {
                        from: ``,
                        to: ``,
                        ...block.grad,
                        dir: e,
                      },
                    })
                  }
                  key={e}
                >
                  {r}
                </button>
              ))}
            </div>
            {block.grad && (
              <React.Fragment>
                <div className={`grad-colors`}>
                  <label>
                    {`시작색 `}
                    <input
                      type={`color`}
                      value={blockColors(block)[0]}
                      onChange={(e) =>
                        onChange({
                          ...block,
                          grad: {
                            ...block.grad,
                            from: e.target.value,
                          },
                        })
                      }
                    />
                  </label>
                  <label>
                    {`끝색 `}
                    <input
                      type={`color`}
                      value={blockColors(block)[1]}
                      onChange={(e) =>
                        onChange({
                          ...block,
                          grad: {
                            ...block.grad,
                            to: e.target.value,
                          },
                        })
                      }
                    />
                  </label>
                  <button
                    type={`button`}
                    className={`mini`}
                    onClick={() => {
                      let [e, r] = blockColors(block);
                      onChange({
                        ...block,
                        grad: {
                          ...block.grad,
                          from: r,
                          to: e,
                        },
                      });
                    }}
                  >{`색 뒤집기`}</button>
                  {(block.grad.from || block.grad.to) && (
                    <button
                      type={`button`}
                      className={`mini`}
                      onClick={() =>
                        onChange({
                          ...block,
                          grad: {
                            ...block.grad,
                            from: ``,
                            to: ``,
                          },
                        })
                      }
                    >{`자동 색`}</button>
                  )}
                </div>
                {contrastColor(block) < 3 && (
                  <p className={`hint`}>
                    {`이 색에서는 글자가 잘 안 보일 수 있습니다. 색을 바꾸거나, 위에서 `}
                    {p.dark ? `밝은` : `어두운`}
                    {` 배경 조합을 골라 글자색을 바꿔주세요.`}
                  </p>
                )}
              </React.Fragment>
            )}
          </div>
          {block.type !== `promo` && (
            <div className={`field`}>
              <div className={`field-head`}>
                <span>{`배경 위쪽 모양`}</span>
              </div>
              <div
                className={`seg`}
                role={`group`}
                aria-label={`배경 위쪽 모양`}
              >
                {[
                  [0, `평평하게`],
                  [50, `완만하게`],
                  [110, `둥글게`],
                ].map(([e, r]) => (
                  <button
                    type={`button`}
                    aria-pressed={(block.arch ?? 0) === e}
                    onClick={() =>
                      onChange({
                        ...block,
                        arch: e,
                      })
                    }
                    key={e}
                  >
                    {r}
                  </button>
                ))}
              </div>
              <label className={`range`}>
                {`높이`}
                <input
                  type={`range`}
                  min={`0`}
                  max={`200`}
                  step={`5`}
                  value={block.arch ?? 0}
                  onChange={(e) =>
                    onChange({
                      ...block,
                      arch: +e.target.value,
                    })
                  }
                />
                <output>{block.arch ?? 0}</output>
              </label>
              {!!block.arch && above === p.bg && !block.grad && (
                <p
                  className={`hint`}
                >{`바로 위 블록과 배경색이 같아 둥근 모양이 보이지 않습니다. 둘 중 하나의 색을 바꿔주세요.`}</p>
              )}
            </div>
          )}
          <div className={`pads`}>
            <div>
              {[
                [`padTop`, `위 여백`],
                [`padBottom`, `아래 여백`],
              ].map(([e, r]) => (
                <label className={`range`} key={e}>
                  {r}
                  <input
                    type={`range`}
                    min={`0`}
                    max={`200`}
                    step={`5`}
                    value={block[e]}
                    onChange={(r) =>
                      onChange({
                        ...block,
                        ...(block.padLink
                          ? {
                              padTop: +r.target.value,
                              padBottom: +r.target.value,
                            }
                          : {
                              [e]: +r.target.value,
                            }),
                      })
                    }
                  />
                  <output>{block[e]}</output>
                </label>
              ))}
            </div>
            <Toggle
              on={!!block.padLink}
              what={`위아래 여백`}
              onClick={() =>
                onChange(
                  block.padLink
                    ? {
                        ...block,
                        padLink: false,
                      }
                    : {
                        ...block,
                        padLink: true,
                        padBottom: block.padTop,
                      },
                )
              }
            />
          </div>
        </React.Fragment>
      )}
    </div>
  );
}
export { IconButton, BlockSettings };
