import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { isOpenableInviteLink, optionLabel } from "@/lib/messages/invite";
import type { useRosterInvites } from "./use-roster-invites";

export function RosterInviteOptionsTable({ optionKeys, invites }: { optionKeys: string[]; invites: ReturnType<typeof useRosterInvites> }) {
  return <fieldset disabled={!invites.loaded} className="grid min-w-0 gap-2">
    <legend className="mb-2 text-sm font-medium">옵션별 초대 정보</legend>
    <div className="min-w-0 overflow-x-auto rounded-lg border">
      <table aria-label="옵션별 초대 정보" className="w-full min-w-[30rem] table-fixed text-left text-sm">
        <colgroup><col className="w-[14%]" /><col className="w-[17%]" /><col className="w-[28%]" /><col className="w-[28%]" /><col className="w-[13%]" /></colgroup>
        <thead className="bg-muted text-xs"><tr>{["반 이름", "입장코드", "입장링크 선택", "선택된 링크 정보", "열어보기"].map(title => <th key={title} className="px-2 py-2">{title}</th>)}</tr></thead>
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
            <td className="break-all px-2 py-2 text-xs text-muted-foreground">{values.linkName || "미선택"}</td>
            <td className="text-center">{isOpenableInviteLink(values.linkName)
              ? <Button variant="outline" size="icon-sm" asChild><a href={values.linkName.trim()} target="_blank" rel="noopener noreferrer" aria-label={label + " 입장 링크 열어보기"}><ExternalLink /></a></Button>
              : <Button variant="outline" size="icon-sm" disabled aria-label={label + " 입장 링크 열어보기"}><ExternalLink /></Button>}</td>
          </tr>;
        })}</tbody>
      </table>
    </div>
    {invites.loading && <p role="status" className="text-xs text-muted-foreground">입장정보를 불러오는 중입니다.</p>}
    {invites.courseId && <Link href={`/services/course-operations/${invites.courseId}`} target="_blank" rel="noreferrer" className="w-fit text-xs underline underline-offset-2">강의 링크 관리</Link>}
  </fieldset>;
}
