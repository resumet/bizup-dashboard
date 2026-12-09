import Link from "next/link";
import { LinkActions } from "@/components/course-operations/link-actions";
import { ExternalLink, Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { isOpenableInviteLink, optionLabel } from "@/lib/messages/invite";
import type { useRosterInvites } from "./use-roster-invites";

export function RosterInviteOptionsTable({ optionKeys, invites }: { optionKeys: string[]; invites: ReturnType<typeof useRosterInvites> }) {
  return <fieldset aria-label="옵션별 초대 정보" disabled={!invites.loaded} className="grid min-w-0 gap-2">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-sm font-medium">옵션별 초대 정보</h3>
      <div className="flex items-center gap-2">
        <Button type="button" variant="outline" size="icon-sm" title="초대 정보 저장" aria-label="초대 정보 저장"
          aria-busy={invites.saving} disabled={!invites.loaded || invites.saving} onClick={() => void invites.save(true)}>
          {invites.saving ? <Loader2 aria-hidden="true" className="animate-spin" /> : <Save aria-hidden="true" />}
        </Button>
        {invites.courseId && <Button variant="outline" size="icon-sm" asChild>
          <Link href={`/services/course-operations/${invites.courseId}#course-links`} target="_blank" rel="noopener noreferrer" title="강의 링크 관리 바로가기" aria-label="강의 링크 관리 바로가기">
            <ExternalLink aria-hidden="true" />
          </Link>
        </Button>}
      </div>
    </div>
    <div className="min-w-0 overflow-x-auto rounded-lg border">
      <table aria-label="옵션별 초대 정보" className="w-full min-w-[30rem] table-fixed text-left text-sm">
        <colgroup><col className="w-[21%]" /><col className="w-[19%]" /><col /><col className="w-16" /><col className="w-14" /></colgroup>
        <thead className="bg-muted text-xs"><tr>{["반 이름", "입장코드", "입장링크 선택", "열어보기", "복사"].map(title => <th key={title} className="px-2 py-2 last:text-center nth-last-2:text-center">{title}</th>)}</tr></thead>
        <tbody>{optionKeys.map(key => {
          const values = invites.optionInvites[key] ?? { entryCode: "", linkName: "" };
          const selectedLink = invites.links.find(link => link.url === values.linkName);
          const label = optionLabel(key);
          return <tr key={key} className="border-t">
            <th scope="row" className="break-words px-2 py-2 font-medium">{label}</th>
            <td className="p-1"><Input aria-label={label + " 입장코드"} placeholder="4~6글자" value={values.entryCode} maxLength={100}
              onBlur={() => void invites.save()} onChange={event => invites.update(key, "entryCode", event.target.value)} /></td>
            <td className="p-1"><Select value={values.linkName} disabled={!invites.loaded} onValueChange={url => {
              invites.update(key, "linkName", url);
              void invites.save();
            }}>
              <SelectTrigger aria-label={label + " 입장링크 선택"} className="w-full min-w-0"><SelectValue placeholder="링크 선택">{values.linkName ? selectedLink?.label ?? "저장된 링크" : undefined}</SelectValue></SelectTrigger>
              <SelectContent position="popper" className="max-w-[min(26rem,90vw)]">
                {invites.links.map(link => <SelectItem key={link.url} value={link.url} textValue={link.label} disabled={!isOpenableInviteLink(link.url)}>
                  <span className="grid min-w-0 gap-1 whitespace-normal"><span>{link.label}{!isOpenableInviteLink(link.url) && " (HTTPS 필요)"}</span><span className="break-all text-xs text-muted-foreground">{link.url}</span></span>
                </SelectItem>)}
                {values.linkName && !selectedLink && <SelectItem value={values.linkName}>저장된 링크 (강의 목록에 없음)</SelectItem>}
                {!invites.links.length && !values.linkName && <SelectItem value="__no_course_links" disabled>등록된 강의 링크가 없습니다.</SelectItem>}
              </SelectContent>
            </Select></td>
            <td className="text-center">{isOpenableInviteLink(values.linkName)
              ? <Button variant="outline" size="icon" asChild><a href={values.linkName.trim()} target="_blank" rel="noopener noreferrer" aria-label={label + " 입장 링크 열어보기"}><ExternalLink /></a></Button>
              : <Button variant="outline" size="icon" disabled aria-label={label + " 입장 링크 열어보기"}><ExternalLink /></Button>}</td>
            <td className="text-center"><LinkActions action="copy" value={values.linkName} label={label + " 입장 링크"} /></td>
          </tr>;
        })}</tbody>
      </table>
    </div>
    {invites.loading && <p role="status" className="text-xs text-muted-foreground">입장정보를 불러오는 중입니다.</p>}
  </fieldset>;
}
