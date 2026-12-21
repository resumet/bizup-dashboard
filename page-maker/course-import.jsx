import { React, createBlock, blockContext, themes, newId } from "./runtime.jsx";
import { fillTemplate, giftGroups, styleAll } from "./project-template.mjs";
import { Dialog, MemoBlock } from "./dialogs.jsx";
import { bindClassHeadings, buildImport, courseSpecs, initialChoices, num, openingBlocks } from "./course-import.mjs";

const queryId = new URLSearchParams(location.search).get("courseId");
async function read(id, signal) {
  const response = await fetch("/api/editor/course-information" + (id ? "?courseId="+encodeURIComponent(id) : ""), {cache:"no-store",signal});
  if (!response.ok) throw Error("강의 정보를 불러오지 못했습니다. 로그인과 강의 접근 권한을 확인해 주세요.");
  return response.json();
}

export function CourseImport({ project, locked, apply, template }) {
  const [open,setOpen] = React.useState(!!queryId);
  const [launch,setLaunch] = React.useState(queryId);
  const [changed,setChanged] = React.useState(false);
  const link = project.blocks.find(b=>b.courseSource)?.courseSource;
  React.useEffect(()=>{
    setChanged(false);
    if (!link) return;
    const controller = new AbortController();
    const check = () => read(link.id, controller.signal).then(data=>{
      if (!controller.signal.aborted) setChanged(data.revision !== link.revision);
    }).catch(()=>{});
    check();
    window.addEventListener("focus",check);
    return ()=>{controller.abort(); window.removeEventListener("focus",check);};
  },[link?.id,link?.revision]);
  function close() {
    setOpen(false);setLaunch(null);
    if (launch) window.parent.postMessage("editor:course-selected",location.origin);
  }
  return <>
    {project.kind !== "thumb" && <button className={"btn course-load"+(changed?" notice":"")} disabled={locked}
      onClick={()=>setOpen(true)}>{changed ? "강의 정보 변경됨" : "강의 정보 가져오기"}</button>}
    {open && <Dialog title="강의 정보 가져오기" onClose={close}>
      <ImportPanel project={project} template={template} initialId={launch || link?.id || ""} startNew={!!launch || project.kind==="thumb"}
        close={close} locked={locked} apply={apply} />
    </Dialog>}
  </>;
}

function summary(data) {
  if (data.items) return data.items.map(row=>[row.label,row.week,row.date,row.title,row.bullets,
    row.before && row.before+row.unit+" →",row.after && row.after+row.unit,row.value].filter(Boolean).join(" · ")).join("\n");
  if (data.months) return data.months.map(m=>m.year+"년 "+m.month+"월 "+Object.keys(m.marks).join(", ")+"일").join("\n");
  return [data.title || data.text,data.desc].filter(Boolean).join("\n");
}

function ImportPanel({ project, template, initialId, startNew, close, locked, apply }) {
  const [list,setList] = React.useState([]);
  const [id,setId] = React.useState(initialId);
  const [course,setCourse] = React.useState(null);
  const [choice,setChoice] = React.useState(null);
  const [useTemplate,setUseTemplate] = React.useState(true);
  const [design,setDesign] = React.useState({theme:"",accent:"",top:"",bottom:""});
  const theme = design.theme || "blush";
  const [fresh,setFresh] = React.useState(startNew || !initialId);
  const [overwrite,setOverwrite] = React.useState(false);
  const [error,setError] = React.useState("");
  const [attempt,retry] = React.useState(0);
  const [busy,setBusy] = React.useState(false);
  const [preview,setPreview] = React.useState(false);
  const [skipped,setSkipped] = React.useState([]);
  const previewBox = React.useRef(null);
  React.useEffect(()=>{if (preview) previewBox.current?.scrollIntoView({block:"start"});},[preview]);
  React.useEffect(()=>{
    const ctl = new AbortController();
    read("",ctl.signal).then(setList).catch(err=>{if(!ctl.signal.aborted)setError(err.message);});
    return ()=>ctl.abort();
  },[attempt]);
  React.useEffect(()=>{
    const ctl = new AbortController();
    setCourse(null);setChoice(null);setError("");setPreview(false);setOverwrite(false);setSkipped([]);
    if (id) read(id,ctl.signal).then(data=>{
      if (ctl.signal.aborted) return;
      const defaults = initialChoices(data);
      const saved = !startNew && project.blocks.find(b=>b.courseSource?.id===id)?.courseSource.settings;
      if (saved) {
        Object.assign(defaults,{differences:saved.differences===true,mapping:{...defaults.mapping,...saved.mapping}});
        defaults.selected = data.classes.filter(c=>saved.selected?.includes(c.id)).map(c=>c.id);
        for (const key of ["prices","gifts","lessons","calendar"]) if (saved[key]===false) defaults[key]=false;
      }
      setChoice(defaults);setCourse(data);
    }).catch(err=>{if(!ctl.signal.aborted)setError(err.message);});
    return ()=>ctl.abort();
  },[id,attempt]);
  const update = patch => {setChoice({...choice,...patch});setPreview(false);};
  const specs = course ? giftGroups(courseSpecs(course,choice,theme),
    fresh ? useTemplate && template?.blocks : project.blocks.filter(b=>b.courseSource?.id===id)) : [];
  const existing = fresh ? [] : project.blocks;
  const matches = bindClassHeadings(existing,id).filter(b=>b.courseSource?.id===id);
  const changes = specs.map(spec=>{
    const old = matches.find(b=>b.courseSource.key===spec.key);
    return {spec,old,changed:!old || JSON.stringify(old.courseSource.data)!==JSON.stringify(spec.data)};
  });
  const result = React.useMemo(()=> {
    const included = specs.filter(s=>fresh || !skipped.includes(s.key));
    if (!course || !included.length) return [];
    const custom = fresh && useTemplate && template;
    const blocks = fresh ? custom ? [] : openingBlocks(project,createBlock,theme) : existing;
    let result = buildImport(blocks,course,included,createBlock,overwrite);
    if (custom) result=buildImport(fillTemplate(custom,result,newId),course,[],createBlock);
    return styleAll(result,design).map(b=>b.courseSource?.id===id ?
      {...b,courseSource:{...b.courseSource,settings:choice,revision:course.revision}} : b);
  },[project,course,choice,design,fresh,overwrite,skipped,template,useTemplate]);
  const check = (key,text,disabled=false) => <label className="ci-check">
    <input type="checkbox" checked={!!choice[key]} disabled={disabled} onChange={e=>update({[key]:e.target.checked})}/>{text}</label>;
  async function confirm() {
    if (busy || !result.length || (!fresh && locked)) return;
    setBusy(true);
    try {
      const latest = await read(id);
      if (JSON.stringify(latest)!==JSON.stringify(course)) {
        setError("강의 정보가 변경됐습니다. 다시 불러와 확인해 주세요."); return;
      }
      await apply({blocks:result, name:course.label+" 유료 상세페이지", fresh, id});
      close();
    } catch(err) {setError(err.message);} finally {setBusy(false);}
  }
  return <div className="ci">
    <fieldset disabled={busy}>
      <label>강의 선택<select value={id} onChange={e=>{setCourse(null);setId(e.target.value);}}>
        <option value="">강의를 선택하세요</option>
        {id && !list.some(c=>c.id===id) && <option value={id}>{course?.label || "연결된 강의"}</option>}
        {list.map(c=><option value={c.id} key={c.id}>{c.label}</option>)}
      </select></label>
      {error && <p role="alert">{error} <button className="btn" onClick={()=>retry(n=>n+1)}>다시 불러오기</button></p>}
      {id && !course && !error && <p role="status">강의 정보 불러오는 중…</p>}
      {course && <>
        <div className="ci-pair">
          <label>적용 위치<select value={fresh?"new":"current"} onChange={e=>{setFresh(e.target.value==="new");setOverwrite(false);setPreview(false);}}>
            <option value="new">새 상세페이지</option>
            {project.kind!=="thumb" && !locked && <option value="current">현재 문서에 {matches.length?"업데이트":"추가"}</option>}
          </select></label>
          {fresh && template && <label>기본 템플릿<select value={useTemplate?"saved":"none"} onChange={e=>setUseTemplate(e.target.value==="saved")}>
            <option value="saved">{template.name}</option><option value="none">사용 안 함</option>
          </select></label>}
        </div>
        <section>
          <strong>모든 블록의 색과 여백</strong>
          <div className="ci-pair">
            <label>색상<select value={design.theme} onChange={e=>setDesign({...design,theme:e.target.value,accent:""})}>
              <option value="">각 블록 설정 유지</option>
              {Object.entries(themes).map(([key,palette])=><option key={key} value={key}>{palette.name}</option>)}
            </select></label>
            <label>강조색 <input type="color" value={design.accent || themes[theme].accent} onChange={e=>setDesign({...design,accent:e.target.value})}/>
              <button type="button" className="mini" disabled={!design.accent} onClick={()=>setDesign({...design,accent:""})}>{design.accent?"초기화":design.theme?"기본색":"기존 유지"}</button>
            </label>
            {["top","bottom"].map(side=><label key={side}>{side==="top"?"위":"아래"} 여백 (px)
              <select value={design[side]} onChange={e=>setDesign({...design,[side]:e.target.value})}>
                <option value="">각 블록 설정 유지</option>
                {Array.from({length:41},(_,i)=><option key={i} value={i*5}>{i*5}px</option>)}
              </select></label>)}
          </div>
        </section>
        <section>
          <div className="ci-pair">{check("lessons","커리큘럼")}{check("calendar","강의 일정 달력")}</div>
          {course.classes.map((c,i)=><div className="ci-class" key={c.id}>
            <label className="ci-check"><input type="checkbox" checked={choice.selected.includes(c.id)}
              onChange={e=>update({selected:e.target.checked?[...choice.selected,c.id]:choice.selected.filter(k=>k!==c.id),...(i===0&&!e.target.checked?{differences:false}:{})})}/>
              {c.name} · {num(c.sessions.length)}회차</label>
            <select aria-label={c.name+" 연결 가격"} value={choice.mapping[c.id]} onChange={e=>update({mapping:{...choice.mapping,[c.id]:e.target.value}})}>
              <option value="">가격 연결 안 함</option>
              {course.options.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </div>)}
          {course.classes.length>1 && check("differences","두 번째 클래스부터 추가·변경 회차만 표시",!choice.lessons || !choice.selected.includes(course.classes[0].id))}
          {choice.differences && <small>달력에는 클래스별 전체 일정이 표시됩니다.</small>}
        </section>
        <section>{check("prices","강의 가격",!course.options.length)}
          {course.options.map(o=><div className="ci-line" key={o.id}><span>{o.name}</span><b>{o.list>o.sale && <><s>{num(o.list)}원</s> {Math.round(100*(1-o.sale/o.list))}% </>} {num(o.sale)}원</b></div>)}
          {!course.options.length && <small>등록된 가격이 없습니다.</small>}
        </section>
        <section>{check("gifts","선물 목록 · "+num(course.gifts.length)+"개",!course.gifts.length)}
          {course.gifts.length>0 && <details><summary>총 {course.gifts.reduce((n,g)=>n+BigInt(g.valueWon||0),0n).toLocaleString("ko-KR")}원 상당</summary>
            {course.gifts.map(g=><div className="ci-line" key={g.id}><span>{g.format} · {g.name}</span><span>{g.valueWon==null?"":num(g.valueWon)+"원"}</span></div>)}
          </details>}
        </section>
        {course.classes.some(c=>choice.selected.includes(c.id) && c.sessions.some(row=>!row.title)) && choice.lessons &&
          <small>제목이 비어 있는 회차가 있습니다. 가져온 뒤 편집기에서 입력할 수 있습니다.</small>}
        {!specs.length && <small>가져올 정보가 없습니다. 강의정보 받기에서 내용을 저장하거나 가져올 항목을 선택하세요.</small>}
        {matches.length>0 && <section>
          <strong>변경 비교</strong>
          {changes.map(({spec,old,changed})=><div key={spec.key}>
            <label className="ci-check">
              <input type="checkbox" checked={!skipped.includes(spec.key)} onChange={e=>setSkipped(e.target.checked?skipped.filter(k=>k!==spec.key):[...skipped,spec.key])}/>
              {spec.data.text || spec.data.title || [course.classes.find(c=>spec.key.startsWith(c.id+":"))?.name,
              ({price:"가격표",benefits:"선물",calendar:"달력",curriculum:"커리큘럼",title:"강의 커리큘럼",notice:"유의사항"})[spec.type]].filter(Boolean).join(" · ")}
              <small>{!old?"추가":changed?"원본 변경":"동일"}</small>
            </label>
            {old && <details><summary>현재 내용과 적용 결과 보기</summary>
              <div className="ci-pair ci-diff">
                <div><b>현재 문서</b><p>{summary(old.data)}</p></div>
                <div><b>적용 결과</b><p>{summary(result.find(b=>b.id===old.id)?.data || old.data)}</p></div>
              </div>
            </details>}
          </div>)}
          <label className="ci-check"><input type="checkbox" checked={overwrite} onChange={e=>setOverwrite(e.target.checked)}/>직접 수정한 문구와 일정도 원본으로 교체</label>
          <small>선택하지 않은 블록은 유지됩니다. 교체 전 미리보기에서 결과를 확인하세요.</small>
        </section>}
        {preview && <div className="ci-preview" ref={previewBox}><div className="page" style={{zoom:Math.min(.65,(window.innerWidth-80)/860)}}>
          {result.filter(b=>!b.hidden).map(b=><MemoBlock key={b.id} block={b} live={false} {...blockContext(result,b)} />)}
        </div></div>}
      </>}
    </fieldset>
    <div className="dialog-actions">
      <button className="btn" disabled={busy} onClick={close}>취소</button>
      <button className="btn" disabled={!result.length||busy} onClick={()=>setPreview(!preview)}>{preview?"미리보기 닫기":"미리보기"}</button>
      <button className="btn primary" disabled={!result.length||busy||!!error||(!fresh&&locked)} onClick={confirm}>{busy?"확인 중…":matches.length?"변경 적용":"가져오기"}</button>
    </div>
  </div>;
}
