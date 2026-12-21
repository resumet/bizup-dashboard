export function availableName(value,names) {
  const base = value?.trim() || "새 상세페이지";
  const used = new Set(names.map(name=>name?.trim()));
  if (!used.has(base)) return base;
  let n=1;
  while (used.has(base+" ("+n+")")) n++;
  return base+" ("+n+")";
}

export function exampleFrom(template,newId) {
  const blocks = structuredClone(template.blocks);
  for (const block of blocks) {
    block.id = newId();
    if (block.courseSource) block.templateKey = block.courseSource.key;
    delete block.courseSource;
  }
  return {id:newId(),name:template.name,updatedAt:Date.now(),kind:"page",blocks};
}

function styledText(previous,value) {
  if (!value || typeof value!=="string" || typeof previous!=="string") return value;
  const font = previous.match(/^(\{(?:[붓검함]:)?)[^{}]*\}$/);
  return font ? font[1]+value+"}" : value;
}

function useDesign(base,next) {
  const data = {...base.data};
  const source = next.courseSource.data;
  for (const [key,value] of Object.entries(source)) {
    if (key==="items") {
      data.items = value.map((row,i)=>{
        const old = base.data.items?.[i] ?? {};
        const item = {...row};
        for (const prop of ["mark","mark2","mockup","mockupFont","image"]) {
          if (old[prop]!=null) item[prop]=old[prop];
        }
        for (const prop of ["label","title","bullets"]) {
          if (row[prop]) item[prop]=styledText(old[prop],row[prop]);
        }
        return item;
      });
    } else if (next.courseSource.key==="gift-heading") {
      if (key==="title" || key==="desc") {
        const pattern=key==="title" ? /[\d,]+(?=\s*가지)/ : /(?:[\d,]+(?:\.\d+)?|OOO)(?=\s*만원)/;
        const amount=value.match(pattern)?.[0];
        data[key]=amount && pattern.test(data[key]) ? data[key].replace(pattern,amount) : styledText(data[key],value);
      } else data[key] ??= value;
    } else {
      data[key]=styledText(data[key],value);
    }
  }
  return {...base,id:next.id,data,courseSource:next.courseSource};
}

// Repeat a manually split gift list on subsequent imports as well.
export function giftGroups(specs,blocks) {
  if (!blocks || !specs.some(s=>s.key==="gifts")) return specs;
  const linked=blocks.some(b=>b.courseSource || b.templateKey);
  const groups=blocks.filter(b=>b.type==="benefits" && (!linked || /^gifts(-\d+)?$/.test(b.courseSource?.key ?? b.templateKey)));
  if (groups.length<2) return specs;
  return specs.flatMap(spec=>{
    if (spec.key!=="gifts") return [spec];
    let start=0;
    return groups.map((block,index)=>{
      const end=index===groups.length-1 ? spec.data.items.length : start+block.data.items.length;
      const items=spec.data.items.slice(start,end);
      start=end;
      return {...spec,key:index ? "gifts-"+index : "gifts",data:{items}};
    });
  });
}

// Match linked sections by class position and role, independent of the old course ID.
// Manually assembled examples use the neighbouring content block to identify labels.
export function fillTemplate(template,generated,newId) {
  const blocks=exampleFrom(template,newId).blocks;
  const byKey = new Map(generated.map(b=>[b.courseSource.key,b]));
  const classes = [...new Set([...byKey.keys()].filter(k=>k.includes(":")).map(k=>k.split(":")[0]))];
  const previous=blocks.map(b=>b.templateKey).filter(k=>k?.includes(":")).map(k=>k.split(":")[0]);
  const ordered=template.blocks.find(b=>b.courseSource?.settings?.selected)?.courseSource.settings.selected ?? [];
  const oldClasses = [...new Set([...ordered.filter(id=>previous.includes(id)),...previous])];
  const linked = blocks.some(b=>b.templateKey);
  let index=0;
  let giftIndex=0;
  const used = new Set();
  const result=[];
  for (const [i,block] of blocks.entries()) {
    const following=blocks[i+1]?.type;
    let key=block.templateKey;
    delete block.templateKey;
    if (key?.includes(":")) {
      const [old,role]=key.split(":");
      key=classes[oldClasses.indexOf(old)]+":"+role;
    } else if (key==="curriculum-heading") key=classes[0]+":curriculum-heading";
    else if (!key && !linked) {
      const prefix=classes[index]+":";
      if (block.type==="price") key="prices";
      if (block.type==="benefits") {
        key=giftIndex ? "gifts-"+giftIndex : "gifts";
        giftIndex++;
      }
      if (block.type==="title" && (block.data.image==="builtin:gift" || /특별혜택/.test(block.data.title))) key="gift-heading";
      else if (block.type==="title" && (following==="curriculum" || (following==="label" && blocks[i+2]?.type==="curriculum"))) key=prefix+"curriculum-heading";
      if (block.type==="label" && following==="benefits") {
        if (!byKey.has("gifts")) continue;
        if (!giftIndex) key="gift-label";
      }
      if (block.type==="label" && following==="curriculum") key=prefix+"name";
      if (block.type==="label" && following==="calendar") key=prefix+"dates";
      if (block.type==="curriculum") key=prefix+"sessions";
      if (block.type==="calendar") key=prefix+"calendar";
      if (block.type==="notice" && ["calendar","curriculum"].includes(blocks[i-1]?.type)) key=prefix+"notice";
      if (block.type==="notice" || (["calendar","curriculum"].includes(block.type) && !["notice","label","calendar"].includes(following))) index++;
    }
    if (!key) { result.push(block); continue; }
    const next=byKey.get(key);
    if (!next || used.has(key)) continue;
    result.push(useDesign(block,next));
    used.add(key);
  }
  // Keep custom block order. Add missing source sections next to their neighbours.
  let cursor=result.length;
  for (const next of generated) {
    const key=next.courseSource.key;
    if (used.has(key)) cursor=result.findIndex(b=>b.courseSource?.key===key)+1;
    else {
      const role=key.split(":")[1];
      const base=role && result.find(b=>b.courseSource?.key.endsWith(":"+role));
      result.splice(cursor++,0,base ? useDesign(base,next) : next);
    }
  }
  return result;
}

export function styleAll(blocks,{theme,accent,top,bottom}) {
  return blocks.map(block=>({
    ...block,
    ...(theme ? {theme,accent:accent||"",grad:undefined} : accent ? {accent} : {}),
    ...(top!=="" ? {padTop:Number(top)} : {}),
    ...(bottom!=="" ? {padBottom:Number(bottom)} : {}),
  }));
}
