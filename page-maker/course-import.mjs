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
  const add = (key,type,data,style=theme) => specs.push({key,type,data,theme:style});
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
    add("gift-heading","title",{title:"수강생 특별혜택 "+num(course.gifts.length)+"가지",small:course.name,
      desc:total ? "총 "+total.toLocaleString("ko-KR")+"원 상당" : ""}, "crimson");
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
      add(c.id+":name","label",{text:c.name,desc:[option && option.name!==c.name ? option.name : "",
        choice.differences && index ? selected.length ? "추가·변경 회차" : "기준 클래스와 동일한 커리큘럼입니다." : ""].filter(Boolean).join(" · ")},style);
      add(c.id+":sessions","curriculum",{items:selected.map(lesson)},style);
    }
    if (choice.calendar) {
      add(c.id+":dates","label",{text:c.name+" 강의 일정",desc:""},style);
      add(c.id+":calendar","calendar",schedule(c.sessions),style);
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

export function buildImport(blocks, course, specs, createBlock, overwrite=false) {
  const output = blocks.map(block => {
    if (block.type !== "promo") return block;
    return {...block, data: {...block.data,
      teacher: course.instructor ?? block.data.teacher,
      round: course.cohort ?? block.data.round,
    }};
  });
  let cursor = output.length;
  for (const spec of specs) {
    const idx = output.findIndex(b=>b.type===spec.type && b.courseSource?.id===course.id && b.courseSource.key===spec.key);
    const block = idx<0 ? createBlock(spec.type,spec.theme) : output[idx];
    const data = idx<0 ? {...block.data,...(spec.type==="title"?{image:"builtin:gift"}:{}),...spec.data} : mergeData(block.data,block.courseSource.data,spec.data,overwrite);
    const updated = {...block,data,courseSource:{id:course.id,key:spec.key,revision:course.revision,data:structuredClone(spec.data)}};
    if (idx<0) output.splice(cursor++,0,updated);
    else {output[idx]=updated;cursor=idx+1;}
  }
  return output;
}
