import { courseNotice, giftHeading } from "./detail-copy.mjs";
const modes = ["온라인", "오프라인", "VOD", "1:1컨설팅", "그룹컨설팅"];
const keys = ["live", "offline", "vod", "consult", "group"];
export const num = n => Number(n).toLocaleString("ko-KR");
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);

export function cleanBullets(text = "") {
  return text.split(/\r?\n/).map(line => line.replace(
    /^\s*(?:(?:[-–—•·ㆍ▪◦●‣○◆▶※]|\*(?![^*\s][^*]*\*)|\d+[.)．](?!\d)|\(\d+\))\s*)+/u, ""
  )).join("\n");
}

export function openingBlocks(project, createBlock, theme) {
  const opening = project.blocks.filter(b => b.type === "promo" || b.type === "hero");
  if (opening.length) return structuredClone(opening);
  return [createBlock("promo","neon"),createBlock("hero",theme)];
}

export function initialChoices(course) {
  return {
    prices: !!course.options.length, gifts: !!course.gifts.length,
    lessons: true, calendar: true, differences: false,
    selected: course.classes.map(c => c.id),
    mapping: Object.fromEntries(course.classes.map(c => [c.id,
      course.options.find(o => o.name.replace(/\s/g,"") === c.name.replace(/\s/g,""))?.id || ""])),
  };
}

function schedule(rows) {
  const months = new Map(), labels = {};
  modes.forEach((mode,i) => { labels["legend" + (i+1)] = rows.some(r => r.format === mode) ? mode : ""; });
  for (const row of rows) {
    const [year, month, day] = row.date.split("-").map(Number);
    const key = row.date.slice(0,7);
    if (!months.has(key)) months.set(key, {year,month,marks:{}});
    const marks = months.get(key).marks;
    const value = modes.indexOf(row.format)+1;
    if (marks[day] && marks[day] !== value) {
      marks[day] = 6;
      labels.legend6 = "여러 수업";
    } else marks[day] = value;
  }
  return {months:[...months.values()].sort((a,b)=>a.year-b.year || a.month-b.month), ...labels, legend6:labels.legend6 || ""};
}

function lesson(row) {
  const date = new Date(row.date + "T00:00:00Z");
  const day = "일월화수목금토"[date.getUTCDay()];
  return { sourceId: row.id, week: num(row.number)+"회차",
    date: (date.getUTCMonth()+1)+"월 "+date.getUTCDate()+"일("+day+") "+(row.timeUndecided ? "시간 미정" : row.time),
    title:row.title, bullets:cleanBullets(row.details), mode:keys[modes.indexOf(row.format)] };
}

export function courseSpecs(course, choice, theme) {
  const specs = [];
  const add = (key,type,data,style=theme,defaults,pad) => specs.push({key,type,data,theme:style,defaults,pad});
  if (choice.prices && course.options.length) {
    const items = course.options.map(o => {
      const compact = o.list % 10000 === 0 && o.sale % 10000 === 0;
      const price = value => value == null ? "" : num(compact ? value / 10000 : value);
      return {sourceId:o.id, label:o.name, before:o.list > o.sale ? price(o.list) : "", after:price(o.sale), unit:compact?"만원":"원"};
    });
    add("prices","price",{items});
  }
  if (choice.gifts && course.gifts.length) {
    const total = course.gifts.reduce((sum,g) => sum + BigInt(g.valueWon || 0),0n);
    const fraction = String(total % 10000n).padStart(4,"0").replace(/0+$/,"");
    const amount = (total / 10000n).toLocaleString("ko-KR") + (fraction ? "."+fraction : "");
    add("gift-heading","title",giftHeading(num(course.gifts.length),amount),"crimson");
    add("gift-label","label",{text:"공통혜택",style:"white",desc:""},"crimson");
    add("gifts","benefits",{items:course.gifts.map(g=>({sourceId:g.id,title:g.name,
      format:({"PDF":"pdf","VOD":"vod","프로그램 이용권":"license"})[g.format] || "",
      value:[g.format==="기타" ? g.format : "", g.valueWon ? num(g.valueWon)+"원 상당" : ""].filter(Boolean).join(" · ")}))},"crimson");
  }
  course.classes.forEach((c,index)=>{
    if (!choice.selected.includes(c.id) || !c.sessions.length) return;
    const selected = choice.differences && index ? c.sessions.filter(s=>s.different) : c.sessions;
    const option = course.options.find(o=>o.id===choice.mapping[c.id]);
    const style = index%2 ? (theme==="violet"?"blush":"violet") : theme;
    if (choice.lessons) {
      add(c.id+":curriculum-heading","title",{small:course.name},style,{},[100,20]);
      add(c.id+":name","label",{text:c.name,desc:[option && option.name!==c.name ? option.name : "",
        choice.differences && index ? selected.length ? "추가·변경 회차" : "기준 클래스와 동일한 커리큘럼입니다." : ""].filter(Boolean).join(" · ")},style);
      add(c.id+":sessions","curriculum",{items:selected.map(lesson)},style);
    }
    if (choice.calendar) {
      add(c.id+":dates","label",{text:choice.lessons ? "강의일정" : c.name+" 강의 일정",desc:"",style:"white"},style);
      add(c.id+":calendar","calendar",schedule(c.sessions),style);
    }
    if (choice.lessons || choice.calendar) {
      add(c.id+":notice","notice",{},style,courseNotice(c.sessions.some(row=>row.format==="오프라인")));
    }
  });
  return specs;
}

// Only update fields supplied by the source. Preserve artwork, styling, local notes and edits.
function mergeFields(current, before, next, overwrite) {
  const result = {...current};
  for (const [key,value] of Object.entries(next)) {
    if (overwrite || same(current[key],before?.[key])) result[key] = value;
  }
  return result;
}
export function classSources(blocks, target) {
  const sources = [];
  let position = 0;
  for (const [index, block] of blocks.entries()) {
    if (block.type !== target.type) continue;
    position++;
    if (block.id === target.id) continue;
    const calendar = target.type === "calendar";
    if (!calendar && !block.data.items?.length) continue;
    const descriptions = {};
    if (calendar) {
      for (let i=1; i<=6; i++) descriptions["legend"+i] = block.data["legend"+i] ?? "";
      if (!Object.values(descriptions).some(text => text.trim())) continue;
    }
    const key = block.courseSource?.key ?? block.templateKey;
    const findLabel = labelKey => labelKey && blocks.find(b => b.type === "label" &&
      b.courseSource?.id === block.courseSource?.id &&
      (b.courseSource?.key ?? b.templateKey) === labelKey);
    const prefix = key?.replace(/:(sessions|calendar)$/, "");
    const previous = blocks[index - 1];
    let name = findLabel(prefix && prefix+":name")?.data.text;
    if (!name) {
      const label = findLabel(prefix && prefix+":dates") || (previous?.type === "label" && previous);
      name = label?.data.text?.replace(/\s*강의\s*일정$/, "").trim();
      if (!name && calendar && blocks[index-2]?.type === "curriculum" && blocks[index-3]?.type === "label")
        name = blocks[index-3].data.text;
    }
    name ||= (calendar ? "강의 일정 " : "커리큘럼 ") + position;
    sources.push({id:block.id, name, items:block.data.items, descriptions});
  }
  return sources;
}

export function prependCurriculum(source, existing) {
  // Copies are local edits and must not participate in the source class's sync.
  const copies = structuredClone(source);
  for (const row of copies) delete row.sourceId;
  return [...copies, ...existing];
}

export function mergeData(current, before, next, overwrite=false) {
  const result = mergeFields(current,before,next,overwrite);
  if (!next.items) return result;
  const previous = new Map((before.items || []).map(row=>[row.sourceId,row]));
  const local = new Map(current.items.map(row=>[row.sourceId,row]));
  const incoming = new Map(next.items.map(row=>[row.sourceId,row]));
  const update = row => mergeFields(local.get(row.sourceId) || {},previous.get(row.sourceId),row,overwrite);
  if (overwrite) {
    result.items = [...next.items.map(update), ...current.items.filter(row=>!row.sourceId)];
  } else {
    result.items = current.items.flatMap(row=>{
      const original = previous.get(row.sourceId);
      if (!original) return [row];
      if (incoming.has(row.sourceId)) return [update(incoming.get(row.sourceId))];
      return same(row,original) ? [] : [row];
    });
    for (const row of next.items) {
      if (!previous.has(row.sourceId) && !local.has(row.sourceId)) result.items.push(row);
    }
  }
  return result;
}

// The original shared heading belonged to the first imported class, which
// may differ from the first class currently selected for an update.
export function bindClassHeadings(blocks, id) {
  if (!id) return blocks;
  return blocks.map((block,index)=>{
    const source = block.courseSource;
    if (source?.id!==id || source.key!=="curriculum-heading") return block;
    const label = blocks.slice(index+1).find(b=>b.courseSource?.id===id && b.courseSource.key.endsWith(":name"));
    if (!label) return block;
    return {...block,courseSource:{...source,key:label.courseSource.key.replace(/:name$/,":curriculum-heading")}};
  });
}

export function buildImport(blocks, course, specs, createBlock, overwrite=false) {
  const output = bindClassHeadings(blocks,course.id).map(block => {
    if (block.type !== "promo") return block;
    return {...block, data: {...block.data,
      teacher: course.instructor ?? block.data.teacher,
      round: course.cohort ?? block.data.round,
    }};
  });
  const linked = b => b.courseSource?.id===course.id;
  const first = output.findIndex(b=>linked(b) && specs.some(s=>s.key===b.courseSource.key));
  let cursor = first < 0 ? output.length : first;
  for (const spec of specs) {
    const idx = output.findIndex(b=>b.type===spec.type && b.courseSource?.id===course.id && b.courseSource.key===spec.key);
    const block = idx<0 ? createBlock(spec.type,spec.theme,spec.defaults,spec.pad) : output[idx];
    const data = idx<0 ? {...block.data,...spec.data} : mergeData(block.data,block.courseSource.data,spec.data,overwrite);
    if (idx>=0 && spec.key==="gift-heading") {
      for (const key of ["eyebrow","badge","image"]) {
        if (!(key in block.courseSource.data) && !block.data[key]) data[key]=spec.data[key];
      }
    }
    const updated = {...block,data,courseSource:{id:course.id,key:spec.key,revision:course.revision,data:structuredClone(spec.data)}};
    if (idx<0) {
      if (spec.key.endsWith(":curriculum-heading")) {
        const labelKey = spec.key.replace(/:curriculum-heading$/,":name");
        const labelIndex = output.findIndex(b=>linked(b) && b.courseSource.key===labelKey);
        if (labelIndex>=0) cursor=labelIndex;
      }
      output.splice(cursor++,0,updated);
    }
    else {output[idx]=updated;cursor=idx+1;}
  }
  return output;
}
