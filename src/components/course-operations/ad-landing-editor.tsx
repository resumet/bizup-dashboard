"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { AdLandingContent } from "./ad-landing-content";
import type { Landing, Variant } from "@/lib/course-ad-landings/model";

export function AdLandingEditor({courseId,variant,name,landing,ready}:{courseId:string;variant:Variant;name:string;landing?:Landing;ready:boolean}) {
  const [images,setImages] = useState<string[]>(landing ? [landing.image_url,...landing.additional_images] : []);
  const [notice,setNotice] = useState(landing?.notice || "");
  const [published,setPublished] = useState(landing?.published || false);
  const [busy,setBusy] = useState(false);
  const [revision,setRevision] = useState(landing?.revision || "");
  const router = useRouter();
  const api = `/api/course-operations/${courseId}/ad-landings/${variant}`;
  async function upload(files: File[]) {
    if (!files.length) return;
    if (files.some(file => file.size > 4_000_000)) { toast("이미지 한 장당 4MB 이하로 선택해 주세요.",{tone:"error"}); return; }
    setBusy(true);
    try {
      for (const file of files) {
        const body = new FormData();
        body.set("file",file);
        const res = await fetch(api + "/images",{method:"POST",body});
        const data = await res.json();
        if (!res.ok) throw new Error(data.message);
        setImages(current => [...current,data.url]);
      }
      toast("이미지를 추가했습니다.");
    } catch (error) { toast(error instanceof Error ? error.message : "업로드하지 못했습니다.",{tone:"error"}); }
    finally { setBusy(false); }
  }
  function move(index:number,offset:number) {
    const next = [...images];
    [next[index],next[index+offset]] = [next[index+offset],next[index]];
    setImages(next);
  }
  async function save() {
    setBusy(true);
    try {
      const body = new FormData();
      body.set("images",JSON.stringify(images)); body.set("notice",notice); body.set("revision",revision);
      if (published) body.set("published","on");
      const res = await fetch(api,{method:"POST",body});
      const data = await res.json();
      if (!res.ok) throw new Error(data.message);
      setRevision(data.revision);
      toast(published ? "공개 페이지에 반영했습니다." : "비공개로 저장했습니다.");
      router.refresh();
    } catch (error) { toast(error instanceof Error ? error.message : "저장하지 못했습니다.",{tone:"error"}); }
    finally { setBusy(false); }
  }
  return <div className="grid items-start gap-6 lg:min-h-0 lg:flex-1 lg:grid-cols-2 lg:grid-rows-[minmax(0,1fr)]">
    <fieldset disabled={busy} className="min-w-0 space-y-5 rounded-xl border p-5 lg:max-h-full lg:overflow-y-auto">
      <label className="grid gap-2 font-medium">상세 이미지
        <input type="file" multiple accept="image/jpeg,image/png,image/webp" onChange={e=>{
          const files = Array.from(e.target.files || []); e.target.value = ""; void upload(files);
        }} />
        <span className="text-sm font-normal text-muted-foreground">여러 장을 선택할 수 있습니다. JPG·PNG·WEBP, 한 장당 최대 4MB.</span>
      </label>
      <ol className="space-y-2 lg:max-h-[20dvh] lg:overflow-y-auto">{images.map((url,index)=><li key={url} className="flex flex-wrap items-center gap-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt="" className="h-12 w-12 rounded border object-cover object-top"/>
        <span className="mr-auto text-sm">이미지 {(index+1).toLocaleString("ko-KR")}</span>
        <Button type="button" size="sm" variant="outline" disabled={!index} onClick={()=>move(index,-1)}>위로</Button>
        <Button type="button" size="sm" variant="outline" disabled={index===images.length-1} onClick={()=>move(index,1)}>아래로</Button>
        <Button type="button" size="sm" variant="ghost" onClick={()=>setImages(images.filter((_,i)=>i!==index))}>제거</Button>
      </li>)}</ol>
      <label className="grid gap-2 font-medium">신청 버튼 위 안내문
        <textarea className="min-h-28 rounded-md border p-3 font-normal" value={notice} onChange={e=>setNotice(e.target.value)}/>
      </label>
      <label className="flex items-center gap-2"><input type="checkbox" checked={published} onChange={e=>setPublished(e.target.checked)} />페이지 공개</label>
      <Button type="button" disabled={busy || !images.length} onClick={()=>void save()}>{busy ? "처리 중" : "저장"}</Button>
    </fieldset>
    <section className="flex min-h-0 flex-col gap-2 lg:h-full"><h2 className="text-lg font-semibold">미리보기</h2><div tabIndex={0} role="region" aria-label="랜딩페이지 미리보기" className="min-h-0 overflow-hidden rounded-xl border lg:overflow-y-auto lg:overscroll-contain">
      <AdLandingContent {...{name,images,notice,ready}} />
    </div></section>
  </div>;
}
