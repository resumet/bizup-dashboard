"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { GripVertical, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { parseGtmInput } from "@/lib/course-ad-landings/gtm";
import { youtubeId } from "@/lib/post-sales/model";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { AdLandingContent } from "./ad-landing-content";
import { paidSources, signupBase, signupLink, signupSource, sourceLabel, type Landing, type Variant } from "@/lib/course-ad-landings/model";

export function AdLandingEditor({courseId,variant,courseLanding,name,instructorName,webinarAt,landing,copying}:{courseId:string;variant:Variant;courseLanding:string|null;name:string;instructorName:string|null;webinarAt:string|null;landing?:Landing;copying?:boolean}) {
  const domestic = variant === "domestic";
  const [landingTitle,setLandingTitle] = useState(domestic ? landing?.landing_title ?? "" : "");
  const [importTitle,setImportTitle] = useState(!landingTitle);
  const [coverUrl,setCoverUrl] = useState(landing?.cover_image_url ?? "");
  const coverPicker = useRef<HTMLInputElement>(null);
  const [images,setImages] = useState<string[]>(landing ? [landing.image_url,...landing.additional_images] : []);
  const [notice,setNotice] = useState(landing?.notice || "");
  const [youtubeUrl,setYoutubeUrl] = useState(landing?.youtube_url || "");
  const invalidVideo = !!youtubeUrl.trim() && !youtubeId(youtubeUrl.trim());
  const [gtmInput,setGtmInput] = useState(landing?.gtm_container_id ?? "");
  const gtmId = parseGtmInput(gtmInput);
  const [signupUrl,setSignupUrl] = useState(landing?.signup_url || signupBase(courseLanding));
  const [preferred,setPreferred] = useState(signupSource(variant,landing?.signup_source));
  const signupHref = signupLink(signupUrl,preferred);
  const [sourceUrl,setSourceUrl] = useState("");
  const [importing,setImporting] = useState(false);
  const [published,setPublished] = useState(landing?.published || false);
  const [busy,setBusy] = useState(false);
  const [progress, setProgress] = useState<{
    total: number; processed: number; failed: number; filename: string;
  } | null>(null);
  const [boxOpen,setBoxOpen] = useState(false);
  const [dragging,setDragging] = useState(false);
  const [draggedImage,setDraggedImage] = useState<string | null>(null);
  const [dropTarget,setDropTarget] = useState<string | null>(null);
  const [selectedImage,setSelectedImage] = useState<string | null>(null);
  const preview = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const dropBox = useRef<HTMLButtonElement>(null);
  const pendingFiles = useRef<File[]>([]);
  const processing = useRef(false);
  useEffect(() => {
    if (boxOpen) dropBox.current?.focus();
  }, [boxOpen]);
  const [revision,setRevision] = useState(landing?.revision || "");
  const router = useRouter();
  const api = `/api/course-operations/${courseId}/ad-landings/${variant}`;
  const draft = {signupHref,name:landingTitle.trim() || name,instructorName,webinarAt,coverUrl,images,notice,youtubeUrl};
  function openPreview() {
    const popup = window.open("about:blank","_blank","popup,width=720,height=900,scrollbars=yes,resizable=yes");
    if (!popup) return toast("브라우저에서 팝업을 허용해 주세요.",{tone:"error"});
    try {
      popup.opener = null;
      popup.sessionStorage.setItem("ad-landing-preview",JSON.stringify(draft));
      popup.location.replace(location.origin + "/public/ad-landings/preview");
    } catch {
      popup.close();
      toast("미리보기를 열 수 없습니다. 브라우저 저장소 설정을 확인해 주세요.",{tone:"error"});
    }
  }
  async function uploadImage(file:File):Promise<string> {
    if (file.size > 4_000_000) throw new Error("이미지 한 장당 4MB 이하로 선택해 주세요.");
    const body = new FormData();
    body.set("file",file);
    const res = await fetch(api + "/images",{method:"POST",body});
    const data = await res.json();
    if (!res.ok) throw new Error(data.message);
    return data.url;
  }
  async function uploadCover(file:File) {
    setBusy(true);
    try {
      setCoverUrl(await uploadImage(file));
      toast("대표이미지를 추가했습니다. 확인 후 저장해 주세요.");
    } catch(error) {
      toast(error instanceof Error ? error.message : "대표이미지를 추가하지 못했습니다.",{tone:"error"});
    } finally { setBusy(false); }
  }
  async function importImages() {
    if (processing.current || busy || importing || !sourceUrl.trim()) return;
    if ((images.length || coverUrl) && !confirm(`현재 대표이미지와 상세 이미지 ${images.length.toLocaleString("ko-KR")}장을 가져온 이미지로 교체할까요? 저장 전까지 공개 페이지는 유지됩니다.`)) return;
    setImporting(true);
    try {
      const res = await fetch(api + "/import", { method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({url:sourceUrl.trim()}) });
      if (!res.headers.get("content-type")?.includes("application/json")) throw new Error("이미지 가져오기에 실패했습니다. 잠시 후 다시 시도해 주세요.");
      const result = await res.json();
      if (!res.ok) throw new Error(result.message);
      if (domestic && importTitle) {
        if (result.title && result.title.length <= 300) setLandingTitle(result.title);
        else toast(result.title ? "원본 제목이 300자를 넘어 기존 제목을 유지합니다." : "원본 제목을 찾지 못해 기존 제목을 유지합니다.",{tone:"info"});
      }
      if (result.coverUrl) setCoverUrl(result.coverUrl);
      setImages(result.images);
      setSelectedImage(null);
      setBoxOpen(false);
      const count = result.images.length.toLocaleString("ko-KR");
      if (result.coverUrl) toast(`대표이미지와 상세 이미지 ${count}장을 가져왔습니다. 확인 후 저장해 주세요.`);
      else toast(`상세 이미지 ${count}장을 가져왔습니다. ${result.coverFailed ? "대표이미지 다운로드에 실패해" : "원본에 대표이미지가 없어"} 대표이미지 설정은 유지합니다.`,{tone:"info"});
    } catch (error) {
      toast(error instanceof Error ? error.message : "이미지를 가져오지 못했습니다.",{tone:"error"});
    } finally { setImporting(false); }
  }
  async function upload(files: File[]) {
    if (!files.length || busy || importing) return;
    pendingFiles.current.push(...files);
    setProgress(current => current
      ? { ...current, total: current.total + files.length }
      : { total: files.length, processed: 0, failed: 0, filename: files[0].name });
    if (processing.current) return;
    processing.current = true;
    let added = 0;
    try {
      while (pendingFiles.current.length) {
        const file = pendingFiles.current.shift()!;
        setProgress(current => current && { ...current, filename: file.name });
        let failed = false;
        try {
          const url = await uploadImage(file);
          setImages(current => [...current,url]);
          added++;
        } catch (error) {
          failed = true;
          toast(file.name + " · " + (error instanceof Error ? error.message : "업로드하지 못했습니다."),{tone:"error"});
        } finally {
          setProgress(current => current && {
            ...current, processed: current.processed + 1, failed: current.failed + Number(failed),
          });
        }
      }
      if (added) toast(`이미지 ${added.toLocaleString("ko-KR")}장을 추가했습니다.`);
    } finally { processing.current = false; setProgress(null); }
  }
  function move(source:string,target:string) {
    setImages(current => {
      const from = current.indexOf(source), to = current.indexOf(target);
      if (from < 0 || to < 0 || from === to) return current;
      const next = [...current];
      next.splice(from,1);
      next.splice(to,0,source);
      return next;
    });
  }
  function selectImage(url:string,index:number) {
    setSelectedImage(url);
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    preview.current?.querySelectorAll("img[data-detail-image]")[index]?.scrollIntoView({
      block: "nearest", behavior: reducedMotion ? "instant" : "smooth",
    });
  }
  async function save() {
    if (gtmId === null) return;
    if (copying && revision && !confirm("기존 구글 전용 랜딩의 이미지와 안내문을 현재 편집 내용으로 교체할까요?")) return;
    setBusy(true);
    try {
      const body = new FormData();
      body.set("images",JSON.stringify(images)); body.set("notice",notice); body.set("revision",revision);
      if (domestic) body.set("landingTitle",landingTitle.trim());
      body.set("gtmContainerId",gtmId);
      body.set("signupUrl",signupUrl.trim());
      body.set("signupSource",preferred);
      body.set("coverUrl",coverUrl);
      body.set("youtubeUrl",youtubeUrl.trim());
      if (published) body.set("published","on");
      const res = await fetch(api,{method:"POST",body});
      const data = await res.json();
      if (!res.ok) throw new Error(data.message);
      setRevision(data.revision);
      setGtmInput(gtmId);
      toast(published ? "공개 페이지에 반영했습니다." : "비공개로 저장했습니다.");
      if (copying) router.replace(`/services/course-operations/${courseId}/ad-landings/google/edit`);
      else router.refresh();
    } catch (error) { toast(error instanceof Error ? error.message : "저장하지 못했습니다.",{tone:"error"}); }
    finally { setBusy(false); }
  }
  return <div className="grid items-start gap-6 lg:grid-cols-2">
    <Dialog open={progress !== null}>
      {progress && <DialogContent showCloseButton={false} aria-describedby={undefined}
        onCloseAutoFocus={event => { event.preventDefault(); dropBox.current?.focus(); }}>
        <DialogTitle className="flex items-center gap-2">
          <LoaderCircle aria-hidden="true" className="size-4 motion-safe:animate-spin" />이미지 최적화 중
        </DialogTitle>
        <div role="status" className="min-w-0 space-y-2">
          <p className="break-all text-sm">{(progress.processed + 1).toLocaleString("ko-KR")}번째 이미지 · {progress.filename}</p>
          <div className="flex justify-between gap-2 text-sm tabular-nums">
            <span>{progress.total.toLocaleString("ko-KR")}장 중 {progress.processed.toLocaleString("ko-KR")}장 처리
              {progress.failed > 0 && ` (실패 ${progress.failed.toLocaleString("ko-KR")}장)`}</span>
            <span>{Math.floor(100 * progress.processed / progress.total)}%</span>
          </div>
        </div>
        <progress aria-label="전체 이미지 처리 진행률" max={progress.total} value={progress.processed}
          className="h-2 w-full overflow-hidden rounded-full accent-primary" />
      </DialogContent>}
    </Dialog>
    <fieldset disabled={busy || importing} className="min-w-0 space-y-4">
      <div className="grid min-w-0 gap-3 rounded-xl border bg-card p-5">
        <label className="grid gap-2 font-medium">기존 무료강의 신청 랜딩페이지 주소
          <Input type="url" required maxLength={2048} value={signupUrl} aria-invalid={!signupHref}
            placeholder="https://www.bizupclass.com/free-courses/…" onChange={e=>setSignupUrl(e.target.value)} />
        </label>
        {!signupHref && <p className="text-sm text-destructive">비즈업클래스 무료 강의 원본 주소를 입력해 주세요.</p>}
        <label className="flex items-center justify-between gap-2 text-sm font-medium">기본 매체
          <select className="rounded-md border bg-background px-3 py-2" value={preferred}
            onChange={e=>setPreferred(signupSource(variant,e.target.value))}>
            {paidSources[variant].map(key=><option key={key} value={key}>{sourceLabel[key]}</option>)}
          </select>
        </label>
        <p className="text-xs text-muted-foreground">광고 링크로 들어오면 해당 매체를 적용합니다. 매체를 확인할 수 없으면 기본 매체를 사용합니다.</p>
        {signupHref && paidSources[variant].map(key=>{
          const href = signupLink(signupUrl,key);
          const code = `<a href="${href.replaceAll("&","&amp;").replaceAll('"',"&quot;")}" rel="nofollow">무료로 신청하기</a>`;
          return <div key={key} className="grid gap-1 rounded-md bg-muted p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <strong className="mr-auto">{sourceLabel[key]} 신청 링크</strong>
              {([["주소 복사",href],["버튼 코드 복사",code]] as const).map(([label,value])=>
                <Button key={label} type="button" variant="outline" size="sm" onClick={async()=>{
                  try { await navigator.clipboard.writeText(value); toast("복사했습니다."); }
                  catch { toast("클립보드 권한을 확인해 주세요.",{tone:"error"}); }
                }}>{label}</Button>)}
            </div>
            <span className="break-all text-xs leading-5">{href}</span>
          </div>;
        })}
      </div>
      <section aria-labelledby="landing-gtm-title" className="grid gap-3 rounded-xl border bg-card p-5">
        <h2 id="landing-gtm-title" className="text-lg font-semibold"><label htmlFor="landing-gtm">Google 태그 관리자 (GTM)</label></h2>
        <div className="flex gap-2">
          <Input id="landing-gtm" value={gtmInput} maxLength={8192} aria-invalid={gtmId===null}
            placeholder="GTM-XXXXXXX 또는 설치 코드 붙여넣기"
            onChange={e=>setGtmInput(parseGtmInput(e.target.value) ?? e.target.value)}
            onPaste={e=>{
              const id=parseGtmInput(e.clipboardData.getData("text/plain"));
              if(id){ e.preventDefault(); setGtmInput(id); }
            }} />
          {gtmInput && <Button type="button" variant="outline" onClick={()=>setGtmInput("")}>제거</Button>}
        </div>
        {gtmId===null ? <p className="text-sm text-destructive">GTM으로 시작하는 컨테이너 ID 한 개를 입력해 주세요.</p> :
          <p className="text-xs text-muted-foreground">저장하면 이 랜딩의 공개 페이지에만 적용됩니다. 추적을 중단하려면 ID를 제거한 뒤 저장하세요.</p>}
      </section>
      <section aria-labelledby="landing-details" className="min-w-0 space-y-5 rounded-xl border bg-card p-5">
        <h2 id="landing-details" className="text-lg font-semibold">상세페이지</h2>
        <div className="grid gap-2">
          <label htmlFor="landing-image-source" className="font-medium">{domestic ? "상세페이지 가져오기" : "랜딩페이지에서 대표이미지와 상세 이미지 가져오기"}</label>
          {domestic && <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={importTitle} onChange={e=>setImportTitle(e.target.checked)}/>
            원본 제목도 함께 가져오기
          </label>}
          <div className="flex flex-wrap gap-2">
            <Input id="landing-image-source" type="url" maxLength={2048} value={sourceUrl} className="min-w-40 flex-1"
              placeholder="랜딩페이지 주소" onChange={event=>setSourceUrl(event.target.value)} />
            <Button type="button" variant="outline" disabled={!sourceUrl.trim() || !!progress || importing} onClick={importImages}>
              {importing ? <><LoaderCircle className="size-4 animate-spin" />가져오는 중</> : domestic ? "가져오기" : "이미지 가져오기"}
            </Button>
          </div>
        </div>
        {domestic && <label className="grid gap-2 font-medium">
          랜딩페이지 제목
          <Input value={landingTitle} maxLength={300} placeholder={name} onChange={e=>{
            setLandingTitle(e.target.value);
            setImportTitle(!e.target.value.trim());
          }}/>
          <span className="text-xs font-normal text-muted-foreground">비워 두면 강의명이 표시됩니다.</span>
        </label>}
        <div role="group" aria-labelledby="landing-cover" className="flex flex-wrap items-center gap-2">
          <span id="landing-cover" className="mr-auto font-medium">대표이미지</span>
          {coverUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={coverUrl} alt="대표이미지" className="h-14 w-24 rounded border object-contain" />
          )}
          <input hidden type="file" ref={coverPicker} accept="image/jpeg,image/png,image/webp,image/gif"
            onChange={e=>{const file=e.target.files?.[0]; e.target.value=""; if(file) void uploadCover(file);}} />
          <Button type="button" variant="outline" onClick={()=>coverPicker.current?.click()}>{coverUrl ? "교체" : "대표이미지 추가"}</Button>
          {coverUrl && <Button type="button" variant="ghost" onClick={()=>setCoverUrl("")}>제거</Button>}
        </div>
        <label className="grid gap-2 font-medium">유튜브 영상
          <Input type="url" maxLength={2048} value={youtubeUrl} onChange={event=>setYoutubeUrl(event.target.value)}
            placeholder="유튜브 영상 링크 (선택)" aria-invalid={invalidVideo} />
          {invalidVideo && <span className="text-sm text-destructive">유튜브 영상 주소를 확인해 주세요.</span>}
        </label>
        <div className="grid gap-2">
          <div className="flex items-center justify-between gap-3"><span className="font-medium">상세 이미지</span>
            <Button type="button" size="sm" variant="outline" aria-expanded={boxOpen}
              onClick={()=>{setBoxOpen(true); dropBox.current?.focus();}}>이미지 추가하기</Button>
          </div>
          <input ref={picker} hidden type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif" onChange={e=>{
            const files = Array.from(e.target.files || []); e.target.value = ""; void upload(files);
          }} />
          {boxOpen && <button type="button" ref={dropBox}
            className={`grid min-h-28 place-content-center gap-1 rounded-lg border-2 border-dashed p-4 text-center focus-visible:outline-2 focus-visible:outline-primary ${dragging ? "border-primary bg-muted" : "border-input"}`}
            onClick={()=>picker.current?.click()}
            onPaste={event=>{
              const clipboard = event.clipboardData;
              const files = Array.from(clipboard.files);
              const items = Array.from(clipboard.items).filter(item=>item.kind === "file");
              const image = files.find(file=>file.type === "image/gif")
                ?? items.find(item=>item.type === "image/gif")?.getAsFile()
                ?? files.find(file=>file.type.startsWith("image/"))
                ?? items.find(item=>item.type.startsWith("image/"))?.getAsFile();
              if (image) { event.preventDefault(); void upload([image]); }
            }}
            onDragOver={event=>{event.preventDefault(); event.dataTransfer.dropEffect="copy"; setDragging(true);}}
            onDragLeave={()=>setDragging(false)}
            onDrop={event=>{
              event.preventDefault(); setDragging(false);
              const files = Array.from(event.dataTransfer.files).sort((a,b)=>a.name.localeCompare(b.name,"ko",{numeric:true}));
              void upload(files);
            }}>
            <span className="text-sm font-medium">파일 선택 · 이미지 붙여넣기 · 끌어다 놓기</span>
            <span className="text-xs text-muted-foreground">JPG·PNG·WebP·GIF, 한 장당 최대 4MB. 여러 장을 끌어다 놓으면 파일명 순으로 추가됩니다.</span>
          </button>}
        </div>
        <ol className="space-y-2">{images.map((url,index)=><li key={url}
          className={`flex flex-wrap items-center gap-2 rounded ${dropTarget === url ? "bg-muted" : ""}`}
          onDragOver={event=>{
            if (!draggedImage) return;
            event.preventDefault(); event.dataTransfer.dropEffect = "move"; setDropTarget(url);
          }}
          onDrop={event=>{
            if (!draggedImage) return;
            event.preventDefault(); move(draggedImage,url); setDraggedImage(null); setDropTarget(null);
          }}>
          <button type="button" draggable={!busy && images.length > 1} disabled={images.length < 2}
            aria-label={`이미지 ${(index+1).toLocaleString("ko-KR")} 순서 변경`} title="드래그하거나 위·아래 방향키로 순서 변경"
            onKeyDown={event=>{
              if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
              event.preventDefault();
              const target = images[index + (event.key === "ArrowUp" ? -1 : 1)];
              if (target) move(url,target);
            }}
            className="flex h-10 w-6 shrink-0 cursor-grab items-center justify-center text-muted-foreground active:cursor-grabbing"
            onDragStart={event=>{
              event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain",url);
              setDraggedImage(url);
            }}
            onDragEnd={()=>{setDraggedImage(null); setDropTarget(null);}}><GripVertical className="size-4" /></button>
          <button type="button" aria-pressed={selectedImage === url} onClick={()=>selectImage(url,index)}
            className="mr-auto flex items-center gap-2 rounded text-sm focus-visible:outline-2 focus-visible:outline-primary">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt="" draggable={false} className="h-12 w-12 rounded border object-cover object-top"/>
          이미지 {(index+1).toLocaleString("ko-KR")}
          </button>
          <Dialog>
            <DialogTrigger asChild><Button type="button" size="sm" variant="outline">크게 보기</Button></DialogTrigger>
            <DialogContent aria-describedby={undefined} className="max-h-[90dvh] w-fit max-w-[95vw] grid-rows-[auto_minmax(0,1fr)] sm:max-w-[95vw]">
              <DialogTitle className="pr-9">상세 이미지 {(index+1).toLocaleString("ko-KR")}</DialogTitle>
              <div tabIndex={0} className="min-h-0 min-w-0 overflow-auto overscroll-contain">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={url} alt={name + " 상세 이미지 " + (index+1).toLocaleString("ko-KR")} className="block h-auto w-auto max-w-none" />
              </div>
            </DialogContent>
          </Dialog>
          <Button type="button" size="sm" variant="ghost" onClick={()=>setImages(images.filter((_,i)=>i!==index))}>제거</Button>
        </li>)}</ol>
        <label className="grid gap-2 font-medium">신청 버튼 위 안내문
          <textarea className="min-h-28 rounded-md border p-3 font-normal" value={notice} onChange={e=>setNotice(e.target.value)}/>
        </label>
      </section>
      {copying && <p className="text-sm text-muted-foreground">국내매체용 영상, 이미지와 안내문을 불러왔습니다. 저장하면 구글 전용 랜딩에 적용됩니다.</p>}
      <label className="flex items-center gap-2"><input type="checkbox" checked={published} onChange={e=>setPublished(e.target.checked)} />페이지 공개</label>
      <div className="grid grid-cols-2 gap-3">
        <Button type="button" className="h-14 bg-violet-600 text-lg font-semibold text-white hover:bg-violet-700" disabled={!!progress || invalidVideo} onClick={openPreview}>미리보기</Button>
        <Button type="button" className="h-14 text-lg font-semibold" disabled={!!progress || !images.length || !signupHref || gtmId===null || invalidVideo} onClick={()=>void save()}>{busy ? "처리 중" : "저장하기"}</Button>
      </div>
    </fieldset>
    <section className="flex min-h-0 flex-col gap-2 lg:sticky lg:top-20 lg:h-[calc(100dvh-7rem)]"><h2 className="text-lg font-semibold">미리보기</h2><div ref={preview} tabIndex={0} role="region" aria-label="랜딩페이지 미리보기" className="min-h-0 overflow-hidden rounded-xl border lg:overflow-y-auto lg:overscroll-contain">
      <AdLandingContent {...draft} selectedImage={selectedImage} />
    </div></section>
  </div>;
}
