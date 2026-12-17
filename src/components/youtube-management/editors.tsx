"use client";
import { useMemo, useState, type ReactNode } from "react";
import { Copy, ExternalLink, Hourglass, Plus, Save, Trash2, Link2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { validWebUrl, type LandingUtm } from "@/lib/course-landing-utms/model";
import { channelLandingUtm, landingUtmUrl } from "@/lib/youtube-management/utm";
import { REQUEST_STATUSES, emptyAppearance, type Appearance } from "@/lib/youtube-management/model";
import type { YoutubeChannelSuggestion } from "@/lib/course-operations/types";
import { courseAppearanceChannels, confirmedFeeSummary, formatAppearanceFee } from "@/lib/youtube-management/course-list";
import { appearanceChannelLabel } from "@/lib/youtube-management/appearance-fees";
import { BatchAppearanceDialog } from "./batch-appearance-dialog";
import { mergeBatchAppearances, resolveBatchChannel } from "@/lib/youtube-management/batch-appearances";
import { toast, ToastNotice } from "@/components/ui/toast";

export function MediaNotice({message,onClose}:{message:string;onClose:()=>void}){
  return <ToastNotice message={message} tone="info" onDismiss={onClose} />;
}
export async function mediaRequest(url:string,payload:unknown){
  const response=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
  const body=await response.json();if(!response.ok)throw new Error(body.message||"저장하지 못했습니다.");return body;
}
function UrlDialog({value,onChange,title,disabled,notify,icon=false}:{value:string;onChange:(value:string)=>void;title:string;disabled:boolean;notify:(message:string)=>void;icon?:boolean}) {
  return <Dialog>
    <DialogTrigger asChild><Button type="button" size={icon ? "icon-sm" : "sm"} variant="outline" disabled={disabled} aria-label={`${title} ${icon ? "보기" : "설정"}`}>{icon ? <Link2 /> : "설정"}</Button></DialogTrigger>
    <DialogContent aria-describedby={undefined}>
      <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
      <Input aria-label={title} type="url" placeholder="https://" maxLength={4000} value={value} disabled={disabled} onChange={event=>onChange(event.target.value)} />
      <p className="text-xs text-muted-foreground">변경 후 표의 저장 버튼을 눌러 주세요.</p>
      <DialogFooter>
        {validWebUrl(value) && <Button type="button" asChild variant="outline"><a href={value} target="_blank" rel="noopener noreferrer"><ExternalLink />열기</a></Button>}
        <Button type="button" variant="outline" disabled={!value} onClick={()=>void navigator.clipboard.writeText(value).then(()=>notify("주소를 복사했습니다.")).catch(()=>notify("복사하지 못했습니다."))}><Copy />복사하기</Button>
        <DialogClose asChild><Button type="button">닫기</Button></DialogClose>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}

export function AppearanceEditor({initial,openApplication=false,publicMode=false,suggestions=[],landingUtms=[],addDisabled=false,onSave,onBatchSave,onDelete,renderHeader}:{initial:Appearance[];openApplication?:boolean;publicMode?:boolean;suggestions?:YoutubeChannelSuggestion[];landingUtms?:LandingUtm[];addDisabled?:boolean;onSave:(row:Appearance)=>Promise<Appearance>;onBatchSave?:(labels:string[])=>Promise<Appearance[]>;onDelete?:(row:Appearance)=>Promise<void>;renderHeader?:(saveButton:ReactNode,busy:boolean)=>ReactNode}){
  const [rows,setRows]=useState(initial);
  const [editingChannel, setEditingChannel] = useState<number | null>(null);
  const [savedRows,setSavedRows]=useState<Record<string, Appearance>>(() => Object.fromEntries(initial.map(row => [row.id, row])));
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  function update(index:number,patch:Partial<Appearance>){setRows(current=>current.map((row,i)=>i===index?{...row,...patch}:row));}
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
  async function autoSaveVideo(index:number) {
    const row=rows[index];
    if(!row?.id||row.video_url===savedRows[row.id]?.video_url)return;
    setBusy(true); setMessage("");
    try { await persist(row,index);setMessage("게시된 영상 주소를 저장했습니다."); }
    catch(error){setMessage(error instanceof Error?error.message:"게시된 영상 주소를 저장하지 못했습니다.");}
    finally{setBusy(false);}
  }
  async function requestBatch(labels: string[]) {
    if (!onBatchSave) throw new Error("일괄출연 신청을 사용할 수 없습니다.");
    setBusy(true);
    try {
      const saved = await onBatchSave(labels);
      const channels = labels.map(label => resolveBatchChannel(label, suggestions));
      setRows(current => mergeBatchAppearances(current, savedRows, saved, channels));
      setSavedRows(current => ({ ...current, ...Object.fromEntries(saved.map(row => [row.id, row])) }));
    } finally { setBusy(false); }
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
        <TableHeader><TableRow><TableHead>채널이름</TableHead>{!publicMode&&<TableHead className="w-24 text-center">자체 진행</TableHead>}<TableHead>출연여부</TableHead>{!publicMode && <TableHead className="text-right">출연료 (부가세 별도)</TableHead>}<TableHead>메모</TableHead><TableHead>UTM</TableHead><TableHead>게시된 영상</TableHead>{!publicMode&&<TableHead className="text-right">작업</TableHead>}</TableRow></TableHeader>
        <TableBody className={publicMode ? undefined : "[&>tr]:border-b-0"}>
          {items.map(({row,index})=>{
            const formId=`appearance-${publicMode?"public":"admin"}-${index}`;
            return <TableRow key={row.id||`new-${index}`} id={row.id ? `appearance-${row.id}` : undefined} className={row.request_status === "declined" ? "bg-muted text-muted-foreground hover:bg-muted [&_input]:text-muted-foreground [&_select]:text-muted-foreground" : undefined}>
              <TableCell className="min-w-44 max-w-60">
                {publicMode ? <span className="block max-w-52 truncate font-medium" title={row.channel_name}>{appearanceChannelLabel(row.channel_name)}</span> : <div className="flex items-center gap-1">
                  <Input form={formId} className="h-9 min-w-0" aria-label={`${index+1}번 채널명`} list="appearance-channel-suggestions" value={editingChannel === index ? row.channel_name : appearanceChannelLabel(row.channel_name, channels[index]?.channelKey)} onFocus={() => setEditingChannel(index)} onBlur={() => setEditingChannel(null)} required maxLength={200} disabled={busy} onChange={event=>{const name=event.target.value;const match=suggestions.find(item=>item.channelName===name||item.alias===name);const channelName=match?.channelName??name;update(index,{channel_name:channelName,landing_utm:channelLandingUtm(channelName,landingUtms),channel_url:match?.channelUrl ?? (suggestions.some(item => item.channelUrl === row.channel_url) ? "" : row.channel_url)});}} />
                  <UrlDialog title="채널 주소" icon value={row.channel_url} disabled={busy} onChange={value=>update(index,{channel_url:value})} notify={setMessage} />
                </div>}
              </TableCell>
              {!publicMode&&<TableCell className="w-24 text-center"><input form={formId} type="checkbox" aria-label={`${index+1}번 자체 진행`} checked={row.is_internal} disabled={busy} onChange={event=>update(index,{is_internal:event.target.checked})} className="size-4 cursor-pointer accent-primary disabled:cursor-not-allowed" /></TableCell>}
              <TableCell className="w-40 min-w-40"><select form={formId} aria-label={`${index+1}번 출연 여부`} className={selectClass} required={publicMode} value={publicMode && !["confirmed","declined"].includes(row.request_status) ? "" : row.request_status} disabled={busy} onChange={event=>{const status=event.target.value as Appearance["request_status"];update(index,{request_status:status,...(status!=="confirmed"?{filming_confirmed:false,filming_date:null,upload_date:null}:{})});}}>{publicMode && <option value="">출연 여부 선택</option>}{Object.entries(REQUEST_STATUSES).filter(([value])=>!publicMode||value==="confirmed"||value==="declined").map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></TableCell>
              {!publicMode && <TableCell className="text-right tabular-nums">{formatAppearanceFee(channels[index].appearanceFee)}</TableCell>}
              <TableCell className="min-w-52">
                <textarea aria-label={`${row.channel_name || (index+1)+"번 채널"} 메모`} className="block min-h-10 w-full resize-y rounded-md border bg-background px-2 py-1.5 text-sm" rows={2} maxLength={5000}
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
          {!items.length&&<TableRow><TableCell colSpan={publicMode?5:8} className="py-8 text-center text-muted-foreground">등록된 출연 요청이 없습니다.</TableCell></TableRow>}
        </TableBody>
      </Table>
  );
  const mainRows = indexedRows.filter(({ row }) => row.request_status !== "requested" && row.request_status !== "declined");
  const sections = (["requested", "declined"] as const).map(status => ({
    status,
    title: `${REQUEST_STATUSES[status]} 채널`,
    items: indexedRows.filter(({ row }) => row.request_status === status),
  }));
  const table = <>
    {(mainRows.length > 0 || !indexedRows.length) && renderTable(mainRows)}
    {sections.filter(({ items }) => items.length > 0).map(({ status, title, items }) => (
      <section key={status} aria-label={title} className="px-0 pt-4 [&:not(:first-child)]:mt-5 [&:not(:first-child)]:border-t">
        <h3 className="mb-2 px-2 text-sm font-semibold">{title} · {items.length.toLocaleString("ko-KR")}개</h3>
        {renderTable(items)}
      </section>
    ))}
  </>;
  return <div className="min-w-0 space-y-3">
    <datalist id="appearance-channel-suggestions">{suggestions.flatMap((item,index)=>[
      <option key={`${index}-name`} value={item.channelName}>{item.channelUrl}</option>,
      ...(item.alias ? [<option key={`${index}-alias`} value={item.alias}>{item.channelName}</option>] : []),
    ])}</datalist>
    {publicMode ? <>
      {renderHeader?.(saveButton, busy)}
      <div className="overflow-hidden rounded-lg border">{table}</div>
    </> : <Card>
      <CardHeader className="flex flex-wrap items-center gap-2">
        <CardTitle className="mr-auto">출연 유튜브 채널</CardTitle>
        {onBatchSave && <BatchAppearanceDialog initiallyOpen={openApplication} rows={[...Object.values(savedRows), ...rows.filter(row => row.request_status === "confirmed")]}
          suggestions={suggestions} disabled={busy || addDisabled} busy={busy} onSubmit={requestBatch} />}
        <Button type="button" size="sm" variant="outline" disabled={busy || addDisabled}
          onClick={() => setRows(current => [...current, emptyAppearance()])}><Plus />출연추가</Button>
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
