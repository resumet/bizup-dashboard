"use client";
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Copy, GripVertical, Hourglass, Save, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { validWebUrl, type LandingUtm } from "@/lib/course-landing-utms/model";
import { landingUtmUrl } from "@/lib/youtube-management/utm";
import { type Appearance } from "@/lib/youtube-management/model";
import type { YoutubeChannelSuggestion } from "@/lib/course-operations/types";
import { courseAppearanceChannels, confirmedFeeSummary, formatAppearanceFee } from "@/lib/youtube-management/course-list";
import { appearanceChannelLabel } from "@/lib/youtube-management/appearance-fees";
import { toast, ToastNotice } from "@/components/ui/toast";

export function MediaNotice({message,onClose}:{message:string;onClose:()=>void}){
  return <ToastNotice message={message} tone="info" onDismiss={onClose} />;
}
export async function mediaRequest(url:string,payload:unknown){
  const response=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
  const body=await response.json();if(!response.ok)throw new Error(body.message||"저장하지 못했습니다.");return body;
}
function UploadChip({ name, saved, draft, busy, onSave }: {
  name: string; saved: string; draft: string; busy: boolean; onSave: (url: string) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const uploaded = validWebUrl(saved.trim());
  const label = uploaded ? "업로드" : "미정";
  return <Dialog open={open} onOpenChange={next => {
    if (busy) return;
    if (next) { setValue(draft); setError(""); }
    setOpen(next);
  }}>
    <DialogTrigger asChild>
      <button type="button" disabled={busy} aria-label={name + " 영상 상태 " + label}
        className={"whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-50 " +
          (uploaded ? "border-emerald-400 bg-emerald-100 text-emerald-800 hover:bg-emerald-200" : "border-slate-300 bg-slate-100 text-slate-600 hover:bg-slate-200")}>
        {label}
      </button>
    </DialogTrigger>
    <DialogContent className="sm:max-w-md" showCloseButton={!busy}>
      <DialogHeader><DialogTitle>{name} · 게시된 영상</DialogTitle></DialogHeader>
      <form className="grid gap-3" noValidate onSubmit={async event => {
        event.preventDefault();
        const url = value.trim();
        if (busy) return;
        if (!url || !validWebUrl(url)) {
          setError(url ? "http 또는 https로 시작하는 올바른 주소를 입력해 주세요." : "게시된 영상 주소를 입력해 주세요.");
          return;
        }
        if (await onSave(url)) setOpen(false);
      }}>
        <DialogDescription>게시된 영상 주소를 입력하고 저장해 주세요.</DialogDescription>
        <Input type="url" required autoFocus maxLength={4000} aria-label="게시된 영상 주소" placeholder="https://www.youtube.com/watch?v=…"
          value={value} disabled={busy} aria-invalid={!!error} onChange={event => { setValue(event.target.value); setError(""); }} />
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <DialogClose asChild><Button type="button" variant="outline" disabled={busy}>취소</Button></DialogClose>
          <Button type="submit" disabled={busy}>{busy ? "저장 중" : "저장"}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}

export function AppearanceEditor({initial,publicMode=false,suggestions=[],landingUtms=[],onSave,onSaveVideo,onDelete,renderHeader}:{initial:Appearance[];openApplication?:boolean;publicMode?:boolean;suggestions?:YoutubeChannelSuggestion[];landingUtms?:LandingUtm[];addDisabled?:boolean;onSave:(row:Appearance)=>Promise<Appearance>;onSaveVideo?:(row:Appearance,videoUrl:string)=>Promise<{revision:number}>;onBatchSave?:(labels:string[])=>Promise<Appearance[]>;onDelete?:(row:Appearance)=>Promise<void>;renderHeader?:(saveButton:ReactNode,busy:boolean)=>ReactNode}){
  const [rows,setRows]=useState(initial);
  const [savedRows,setSavedRows]=useState<Record<string, Appearance>>(() => Object.fromEntries(initial.map(row => [row.id, row])));
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [draggingId,setDraggingId]=useState<string|null>(null);
  const rowNodes=useRef(new Map<string,HTMLTableRowElement>());
  const previousRowRects=useRef<Map<string,DOMRect>|null>(null);
  function captureRowPositions(){previousRowRects.current=new Map([...rowNodes.current].map(([id,node])=>[id,node.getBoundingClientRect()]));}
  useLayoutEffect(()=>{
    const previous=previousRowRects.current;
    if(!previous)return;
    rowNodes.current.forEach((node,id)=>{
      const before=previous.get(id);
      if(!before)return;
      const after=node.getBoundingClientRect();
      const x=before.left-after.left;
      const y=before.top-after.top;
      if((x||y)&&!window.matchMedia("(prefers-reduced-motion: reduce)").matches)node.animate([{transform:`translate(${x}px,${y}px)`},{transform:"translate(0, 0)"}],{duration:220,easing:"cubic-bezier(0.2, 0.8, 0.2, 1)"});
    });
    previousRowRects.current=null;
  },[rows]);
  function update(index:number,patch:Partial<Appearance>){setRows(current=>current.map((row,i)=>i===index?{...row,...patch}:row));}
  function reorderRows(source:number,target:number){
    if(source===target)return;
    captureRowPositions();
    setRows(current=>{if(source<0||target<0||source>=current.length||target>=current.length)return current;const next=[...current];const [moved]=next.splice(source,1);next.splice(target,0,moved);return next;});
  }
  function persist(row:Appearance,index:number) {
    return onSave(row).then((saved) => {
      update(index,saved);
      setSavedRows(current=>({...current,[saved.id]:saved}));
      return saved;
    });
  }
  async function saveAll() {
    const changedRows=rows.map((row,index)=>({row,index})).filter(({row})=>JSON.stringify(row)!==JSON.stringify(savedRows[row.id]));
    if(!changedRows.length)return;
    setBusy(true); setMessage("");
    try { for(const {row,index} of changedRows)await persist(row,index);toast("출연 정보를 저장했습니다."); }
    catch(error){toast(error instanceof Error?error.message:"저장하지 못했습니다.", { tone: "error" });}
    finally{setBusy(false);}
  }
  async function autoSaveVideo(index:number, videoUrl=rows[index]?.video_url ?? "") {
    const row=rows[index];
    const url=videoUrl.trim();
    if (!row?.id || busy) return false;
    if (url === savedRows[row.id]?.video_url) {
      if (row.video_url !== url) update(index,{video_url:url});
      return true;
    }
    setBusy(true); setMessage("");
    try {
      if (onSaveVideo) {
        const {revision}=await onSaveVideo(row,url);
        const patch={revision,video_url:url};
        update(index,patch);
        setSavedRows(current=>({...current,[row.id]:{...current[row.id],...patch}}));
      } else {
        await persist({...row,video_url:url},index);
      }
      toast(url ? "게시된 영상 주소를 저장했습니다." : "게시된 영상 주소를 삭제했습니다.");
      return true;
    }
    catch(error){toast(error instanceof Error?error.message:"게시된 영상 주소를 저장하지 못했습니다.",{tone:"error"});return false;}
    finally{setBusy(false);}
  }
  const channels = useMemo(() => publicMode ? [] : courseAppearanceChannels(suggestions, rows), [publicMode, rows, suggestions]);
  const fees = confirmedFeeSummary(channels);
  const hasChanges=rows.some(row=>JSON.stringify(row)!==JSON.stringify(savedRows[row.id]));
  const saveButton = <Button type="button" size="sm" disabled={busy || !hasChanges} onClick={() => void saveAll()}>
    {busy ? <Hourglass className="animate-spin" /> : <Save className={publicMode ? "hidden sm:block" : undefined} />}{busy ? "저장 중" : "저장"}
  </Button>;
  const selectClass="h-9 w-full rounded-md border bg-background px-2 text-sm disabled:cursor-not-allowed disabled:opacity-50";
  const indexedRows = rows.map((row, index) => ({ row, index }));
  const renderTable = (items: typeof indexedRows) => (
      <Table className={publicMode?"min-w-[760px]":"min-w-[1040px]"}>
        <TableHeader><TableRow><TableHead>채널이름</TableHead>{!publicMode&&<TableHead className="w-24 text-center">자체 진행</TableHead>}<TableHead>출연여부</TableHead>{!publicMode&&<><TableHead>촬영완료</TableHead><TableHead>업로드</TableHead></>}{!publicMode && <TableHead className="text-right">출연료 (부가세 별도)</TableHead>}<TableHead>메모</TableHead><TableHead>UTM</TableHead><TableHead>게시된 영상</TableHead>{!publicMode&&<TableHead className="text-right">작업</TableHead>}</TableRow></TableHeader>
        <TableBody className={publicMode ? undefined : "[&>tr]:border-b-0"}>
          {items.map(({row,index})=>{
            const formId=`appearance-${publicMode?"public":"admin"}-${index}`;
            const rowKey=row.id||`new-${index}`;
            return <TableRow key={rowKey} ref={node=>{if(node)rowNodes.current.set(rowKey,node);else rowNodes.current.delete(rowKey);}} onDragOver={!publicMode&&draggingId ? event=>{const source=rows.findIndex((item,i)=>(item.id||`new-${i}`)===draggingId);if(source>=0&&((rows[source].request_status==="declined")===(row.request_status==="declined"))&&source!==index){event.preventDefault();reorderRows(source,index);}} : undefined} onDrop={!publicMode ? event=>{event.preventDefault();setDraggingId(null);} : undefined} id={row.id ? `appearance-${row.id}` : undefined} className={`transition-[transform,box-shadow,background-color] duration-200 ${draggingId===rowKey ? "relative z-20 scale-[1.01] bg-sky-50 shadow-[0_10px_26px_rgba(15,23,42,0.22)] ring-2 ring-sky-400/70 dark:bg-sky-950/80" : row.request_status === "declined" ? "bg-muted text-muted-foreground hover:bg-muted [&_input]:text-muted-foreground [&_select]:text-muted-foreground" : ""}`}>
              <TableCell className="min-w-44 max-w-60">
                <div className="flex items-center gap-2">
                  {!publicMode && <button type="button" draggable={!busy} aria-label={`${appearanceChannelLabel(row.channel_name)} 이동 핸들`} className="cursor-grab touch-none text-muted-foreground active:cursor-grabbing" onDragStart={event=>{setDraggingId(rowKey);event.dataTransfer.effectAllowed="move";event.dataTransfer.setData("text/plain",rowKey);}} onDragEnd={()=>setDraggingId(null)}><GripVertical className="size-4" /></button>}
                  {publicMode ? <span className="block max-w-52 truncate font-medium" title={row.channel_name}>{appearanceChannelLabel(row.channel_name)}</span> : row.channel_url ? <a className="max-w-52 truncate font-medium text-primary hover:underline" href={row.channel_url} target="_blank" rel="noopener noreferrer" title={row.channel_name}>{appearanceChannelLabel(row.channel_name)}</a> : <span className="max-w-52 truncate font-medium" title={row.channel_name}>{appearanceChannelLabel(row.channel_name)}</span>}
                </div>
              </TableCell>
              {!publicMode&&<TableCell className="w-24 text-center"><input form={formId} type="checkbox" aria-label={`${index+1}번 자체 진행`} checked={row.is_internal} disabled={busy} onChange={event=>update(index,{is_internal:event.target.checked})} className="size-4 cursor-pointer accent-primary transition-transform duration-150 active:scale-90 disabled:cursor-not-allowed motion-reduce:transition-none" /></TableCell>}
              <TableCell className="w-40 min-w-40">{publicMode ? <select form={formId} aria-label={`${index+1}번 출연 여부`} className={selectClass} required value={!['confirmed','declined'].includes(row.request_status) ? "" : row.request_status} disabled={busy} onChange={event=>{const status=event.target.value as Appearance["request_status"];update(index,{request_status:status,...(status!=="confirmed"?{filming_confirmed:false,filming_date:null,upload_date:null}:{})});}}><option value="">출연 여부 선택</option><option value="declined">출연 불가</option><option value="confirmed">확정</option></select> : row.request_status === "declined" ? <span className="rounded-full bg-red-100 px-2.5 py-1 text-xs font-medium text-red-800">출연 불가</span> : <button type="button" aria-pressed={row.request_status === "confirmed"} aria-label={`${row.channel_name} 출연 여부 ${row.request_status === "confirmed" ? "확정" : "검토중"}`} disabled={busy} onClick={()=>update(index,row.request_status === "confirmed" ? {request_status:"requested",filming_confirmed:false,filming_date:null,upload_date:null} : {request_status:"confirmed"})} className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-all duration-150 ease-out active:scale-95 motion-reduce:transition-none ${row.request_status === "confirmed" ? "border-blue-500 bg-blue-50 text-blue-700 shadow-sm hover:bg-blue-100" : "border-red-500 bg-red-50 text-red-700 shadow-sm hover:bg-red-100"}`}>{row.request_status === "confirmed" ? "확정" : "검토중"}</button>}</TableCell>
              {!publicMode && <TableCell><button type="button" aria-pressed={row.filming_completed} disabled={busy || row.request_status !== "confirmed"} onClick={()=>update(index,{filming_completed:!row.filming_completed})} className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-all duration-150 ease-out active:scale-95 motion-reduce:transition-none disabled:cursor-not-allowed disabled:opacity-50 ${row.filming_completed ? "border-blue-500 bg-blue-100 text-blue-800" : "border-red-500 bg-red-100 text-red-800"}`}>{row.filming_completed ? "완료" : "미촬영"}</button></TableCell>}
              {!publicMode && <TableCell>
                <UploadChip name={appearanceChannelLabel(row.channel_name)} saved={savedRows[row.id]?.video_url ?? ""}
                  draft={row.video_url ?? ""} busy={busy} onSave={url=>autoSaveVideo(index,url)} />
              </TableCell>}
              {!publicMode && <TableCell className="text-right tabular-nums">{formatAppearanceFee(channels[index].appearanceFee)}</TableCell>}
              <TableCell className="min-w-52">
                <Input aria-label={`${row.channel_name || (index+1)+"번 채널"} 메모`} className="h-9" maxLength={5000}
                  value={row.note ?? ""} disabled={busy} onChange={event=>update(index,{note:event.target.value})} />
              </TableCell>
              <TableCell className="min-w-40 max-w-52">
                <div className="flex items-center gap-1">
                  {publicMode ? (row.landing_utm ? (validWebUrl(row.landing_utm) ? <a className="max-w-44 truncate text-sm text-primary underline" href={row.landing_utm} title={row.landing_utm} target="_blank" rel="noopener noreferrer">{row.landing_utm}</a> : <span className="max-w-44 truncate" title={row.landing_utm}>{row.landing_utm}</span>) : <span className="text-muted-foreground">—</span>) : <select form={formId} className={`${selectClass} max-w-44`} aria-label={`${index+1}번 랜딩 UTM`} value={row.landing_utm} disabled={busy} onChange={event=>update(index,{landing_utm:event.target.value})}>
                    <option value="">{landingUtms.length?"UTM 선택":"등록된 UTM 없음"}</option>
                    {row.landing_utm&&!landingUtms.some(item=>landingUtmUrl(item)===row.landing_utm)&&<option value={row.landing_utm}>기존 UTM</option>}
                    {landingUtms.map(item=><option key={item.id} value={landingUtmUrl(item)}>{item.referral_code||item.channel} · {item.medium}</option>)}
                  </select>}
                  {row.landing_utm&&<Button type="button" variant="ghost" size="icon-sm" aria-label={`${index+1}번 UTM 복사`} onClick={()=>void navigator.clipboard.writeText(row.landing_utm).then(()=>setMessage("UTM을 복사했습니다.")).catch(()=>setMessage("복사하지 못했습니다."))}><Copy /></Button>}
                </div>
              </TableCell>
              <TableCell className="min-w-56"><Input form={formId} className="h-9" aria-label={`${index+1}번 게시된 영상 주소`} type="url" placeholder="https://" value={row.video_url} disabled={busy} onChange={event=>update(index,{video_url:event.target.value})} onBlur={()=>void autoSaveVideo(index)} /></TableCell>
              {!publicMode&&<TableCell><div className="flex justify-end"><Button type="button" size="icon-sm" variant="ghost" disabled={busy} aria-label={`${index+1}번 출연 삭제`} onClick={async()=>{if(!window.confirm("출연 정보를 삭제하시겠습니까?"))return;setBusy(true);try{if(row.id&&onDelete)await onDelete(row);setRows(current=>current.filter((_,i)=>i!==index));setSavedRows(current=>{const next={...current};delete next[row.id];return next;});setMessage("삭제했습니다.");}catch(error){setMessage(error instanceof Error?error.message:"삭제하지 못했습니다.");}finally{setBusy(false);}}}><Trash2 /></Button></div></TableCell>}
            </TableRow>;
          })}
          {!items.length&&<TableRow><TableCell colSpan={publicMode?5:9} className="py-8 text-center text-muted-foreground">등록된 출연 요청이 없습니다.</TableCell></TableRow>}
        </TableBody>
      </Table>
  );
  const activeRows = indexedRows.filter(({ row }) => row.request_status !== "declined");
  const declinedRows = indexedRows.filter(({ row }) => row.request_status === "declined");
  const table = publicMode ? renderTable(indexedRows) : <>
    <section aria-label="확정/검토중" className="px-0 pt-2" onDragOver={event=>event.preventDefault()} onDrop={event=>{event.preventDefault();const source=rows.findIndex((item,i)=>(item.id||`new-${i}`)===draggingId);if(source>=0&&rows[source]?.request_status==="declined"){captureRowPositions();update(source,{request_status:"requested",filming_confirmed:false,filming_date:null,upload_date:null,filming_completed:false});}setDraggingId(null);}}>
      <h3 className="mb-2 px-2 text-sm font-semibold">확정/검토중 · {activeRows.length.toLocaleString("ko-KR")}개</h3>
      {activeRows.length ? renderTable(activeRows) : <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">채널을 이곳에 끌어 놓으면 검토중으로 이동합니다.</div>}
    </section>
    <section aria-label="출연 불가" className="mt-5 border-t px-0 pt-4" onDragOver={event=>event.preventDefault()} onDrop={event=>{event.preventDefault();const source=rows.findIndex((item,i)=>(item.id||`new-${i}`)===draggingId);if(source>=0&&rows[source]?.request_status!=="declined"){captureRowPositions();update(source,{request_status:"declined",filming_confirmed:false,filming_date:null,upload_date:null,filming_completed:false});}setDraggingId(null);}}>
      <h3 className="mb-2 px-2 text-sm font-semibold">출연 불가 · {declinedRows.length.toLocaleString("ko-KR")}개</h3>
      {declinedRows.length ? renderTable(declinedRows) : <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">출연 불가로 옮길 채널을 이곳에 끌어 놓으세요.</div>}
    </section>
  </>;
  return <div className="min-w-0 space-y-3">
    {publicMode ? <>
      {renderHeader?.(saveButton, busy)}
      <div className="overflow-hidden rounded-lg border">{table}</div>
    </> : <Card>
      <CardHeader className="flex flex-wrap items-center gap-2">
        <CardTitle className="mr-auto">출연 유튜브 채널</CardTitle>
        {saveButton}
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-end gap-2 text-sm" aria-live="polite">
          <span>확정 출연료 합계 (부가세 포함)</span><strong className="text-lg tabular-nums">{formatAppearanceFee(fees.total)}</strong>
          {fees.total !== null && fees.missing > 0 && <span className="text-muted-foreground">미등록 {fees.missing.toLocaleString("ko-KR")}개</span>}
        </div>
        {table}
      </CardContent>
    </Card>}
    <MediaNotice message={message} onClose={()=>setMessage("")} />
  </div>;
}
