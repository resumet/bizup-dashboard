"use client";

import { useRef, useState } from "react";
import { Link2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { issueCourseShortLink, ShortLinkIssueError } from "@/lib/short-links/browser";
import { landingPath, paidChannel, paidMedia, paidSources, paidLinkQuery, sourceLabel, type PaidSource, type Variant } from "@/lib/course-ad-landings/model";
import { LinkActions } from "./link-actions";

type LinkProps = { courseId: string; variant: Variant; origin: string; saved: Record<PaidSource,string> };

function Address({value,label}:{value:string;label:string}) {
  return <div className="flex items-center gap-2">
    <span className="min-w-0 flex-1 break-all text-sm">{value}</span>
    <LinkActions value={value} label={label} />
  </div>;
}

function TrackingRow({courseId,variant,origin,source,saved}: LinkProps & { source: PaidSource }) {
  const url = origin + landingPath(courseId, variant) + "?" + paidLinkQuery(source);
  const name = sourceLabel[source];
  const [issued,setIssued] = useState("");
  const shortUrl = issued || saved[source];
  const [busy,setBusy] = useState(false);
  const retry = useRef<{idempotencyKey:string;reviewToken?:string} | null>(null);

  async function issue() {
    if (busy || shortUrl) return;
    setBusy(true);
    try {
      retry.current ??= {idempotencyKey:crypto.randomUUID()};
      const request = () => issueCourseShortLink({
        course_id:courseId, field:`${source}AdShortLink`, destination_url:url, persistAdLink:true, ...retry.current!,
      });
      const result = await request().catch(error=>{
        if (!(error instanceof ShortLinkIssueError && error.reviewToken)) throw error;
        retry.current = null;
        const existing = error.existingLinks.map(link=>link.shortUrl);
        if (!window.confirm([error.message,...existing,name+" 단축링크를 추가로 발급할까요?"].join("\n"))) return null;
        retry.current = {idempotencyKey:crypto.randomUUID(),reviewToken:error.reviewToken};
        return request();
      });
      if (!result) return;
      retry.current = null;
      setIssued(result.short_url);
      toast(result.existing ? "기존 단축링크를 불러왔습니다." : name+" 단축링크를 발급하고 저장했습니다.");
    } catch (error) {
      if (error instanceof ShortLinkIssueError && error.status < 500 && error.status !== 429) retry.current = null;
      toast(error instanceof Error ? error.message : "단축링크를 발급하지 못했습니다.",{tone:"error"});
    } finally { setBusy(false); }
  }

  return <tr className="border-t">
    <th scope="row">{name}</th>
    <td>{paidChannel}</td>
    <td>{paidMedia[source]}</td>
    <td><Address value={url} label={name+" UTM 주소"} /></td>
    <td>{shortUrl ? <Address value={shortUrl} label={name+" 단축링크"} /> :
      <Button type="button" variant="outline" size="sm" disabled={busy} onClick={issue} aria-label={name+" 단축링크 생성"}>
        <Link2 />{busy ? "발급 중…" : "단축링크 생성"}
      </Button>}
    </td>
  </tr>;
}

export function AdLandingLinks(props: LinkProps) {
  return <section className="min-w-0 space-y-3">
    <h3 className="font-semibold">UTM 생성</h3>
    <div className="overflow-x-auto rounded-lg border">
      <table aria-label="매체별 UTM 및 단축링크" className="w-full min-w-[850px] table-fixed text-left text-sm [&_td]:p-3 [&_th]:p-3">
        <thead className="bg-muted"><tr>
          <th scope="col" className="w-24">매체</th>
          <th scope="col" className="w-28">채널</th>
          <th scope="col" className="w-28">매체 코드</th>
          <th scope="col">UTM 원본 주소</th>
          <th scope="col" className="w-[32%]">단축링크 (bizup.im)</th>
        </tr></thead>
        <tbody>{paidSources[props.variant].map(source=><TrackingRow key={source} {...props} source={source} />)}</tbody>
      </table>
    </div>
  </section>;
}
