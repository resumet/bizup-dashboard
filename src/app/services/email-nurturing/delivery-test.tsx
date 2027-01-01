"use client";

import { useState } from "react";
import { kst, validEmail, seriesTestAddress, stageName, stages, testSeries, type Template } from "@/lib/email-nurturing/model";
import { toast } from "@/components/ui/toast";
import type { Act } from "./manager";

type Result = {
  run?: {
    created_at: string;
    accepted_at?: string;
    delivered_at?: string;
    opened_at?: string;
    clicked_at?: string;
    failure?: string;
    reset_at?: string;
  };
  blocked?: string;
  customer?: string;
};

export function SeriesTest({act, templates, ready}: {
  act: Act; templates: Template[]; ready: boolean;
}) {
  const [sending, setSending] = useState(false);
  const plan = testSeries(templates);
  const missing = stages.filter(step=>!plan.some(item=>item.step===step));
  async function sendSeries() {
    if (!confirm(seriesTestAddress+" 한 주소로 저장된 자동 발송 메일 "+plan.length+"통을 차례로 보낼까요? 저장하지 않은 수정은 포함되지 않습니다.")) return;
    setSending(true);
    try {
      const result = await act({action:"test-series",email:seriesTestAddress,confirmed:true,
        drafts:plan.map(({draft})=>({id:draft.id,version:draft.updated_at}))});
      if(result) toast("테스트 메일 "+result.sent+"통을 발송했습니다.");
    } finally {
      setSending(false);
    }
  }
  return (
    <details className="min-w-0 rounded-lg border p-3 text-sm">
      <summary className="cursor-pointer font-medium">전체 이메일 순차 테스트</summary>
      <div className="mt-3 grid min-w-0 gap-3 wrap-anywhere">
        <p><strong>{seriesTestAddress}</strong> 한 곳에 단계별 최신 저장본을 1초 이상 간격으로 보냅니다. 수동 초안과 저장하지 않은 내용은 제외합니다.</p>
        <ol className="space-y-2">
          {plan.map(({draft,step,label},i)=><li key={step}>
            <strong>{i+1}. {label}</strong> · {draft.content.subject || "제목 없음"}
          </li>)}
        </ol>
        {missing.length>0 && <p>저장본이 없어 건너뛰는 단계 · {missing.map(s=>stageName(s)).join(", ")}</p>}
        {!ready && <p>운영 발송 상태와 링크 저장 여부를 확인하세요.</p>}
        <button type="button" className="rounded-md border px-3 py-2 font-medium enabled:cursor-pointer enabled:hover:bg-muted disabled:opacity-50"
          onClick={sendSeries} disabled={sending || !ready || !plan.length}>
          {sending ? "차례로 발송 중…" : "전체 "+plan.length+"통 테스트 발송"}
        </button>
      </div>
    </details>
  );
}

export function DeliveryTest({act, id, version, ready}: {
  act: Act; id: string; version?: string; ready: boolean;
}) {
  const [address, setAddress] = useState(seriesTestAddress);
  const [status, setStatus] = useState<Result>();
  const email = address.trim().toLowerCase();
  const valid = validEmail(email);
  const run = status?.run;
  async function check(reset = false) {
    if (reset && !confirm(email + "의 이 강의 테스트 수신거부만 초기화할까요? 기존 테스트 링크는 만료됩니다.")) return;
    const result = await act({action: reset ? "test-reset" : "test-status", email, confirmed: true});
    if (result) {
      setStatus(result as Result);
      if (reset) toast("테스트 수신거부를 초기화했습니다.");
    }
  }
  async function send() {
    if (!confirm(email + " 주소 1개로 실제 테스트 메일을 보냅니다. 직접 관리하거나 테스트에 동의한 주소가 맞습니까?")) return;
    const result = await act({action:"test-send",email,id,version,confirmed:true});
    if (result) toast("수신거부 테스트 메일을 발송했습니다.");
    await check();
  }
  return <details className="rounded-lg border p-3">
    <summary>수신거부 테스트</summary>
    <div className="mt-3 grid gap-3">
      <label>테스트 수신 주소
        <input type="email" placeholder="직접 관리하는 이메일 주소" value={address}
          onChange={e=>{setAddress(e.target.value); setStatus(undefined);}} />
      </label>
      <p>고객 명단과 별도로 한 주소에 실제 메일을 보냅니다. 테스트 링크의 수신거부는 이 강의의 내 테스트에만 적용됩니다.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={!ready || !valid || !!status?.blocked || !!status?.customer} onClick={send}>테스트 메일 보내기</button>
        <button type="button" disabled={!valid} onClick={()=>check()}>상태 조회</button>
      </div>
      {!ready && <p>링크와 초안을 저장한 뒤 미리보기를 확인하세요. 운영 발송이 켜져 있어야 합니다.</p>}
      {status && <div aria-live="polite" className="grid gap-2">
        {status.customer && <p>고객 수신거부·반송·신고로 차단된 주소입니다. 테스트 초기화로 해제할 수 없습니다.</p>}
        {run ? <>
          <strong>최근 테스트 · {kst(run.created_at)} (한국 시간)</strong>
          {run.failure && <p>발송 상태 · {({bounced:"반송",complained:"스팸 신고",failed:"실패"} as Record<string,string>)[run.failure] || "결과 미확인"}</p>}
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
            <dt>SES 접수</dt><dd>{kst(run.accepted_at) || "미확인"}</dd>
            <dt>수신 서버 전달</dt><dd>{kst(run.delivered_at) || "미확인"}</dd>
            <dt>열람 추정</dt><dd>{kst(run.opened_at) || "기록 없음"}</dd>
            <dt>링크 클릭</dt><dd>{kst(run.clicked_at) || "기록 없음"}</dd>
            <dt>테스트 수신거부</dt><dd>{kst(status.blocked) || (run.reset_at ? "초기화됨" : "미등록")}</dd>
          </dl>
          <p>메일에서 링크를 확인한 후 상태 조회를 다시 누르세요. 이미지 차단이나 자동 링크 검사로 기록이 달라질 수 있습니다.</p>
        </> : <p>이 강의에서 이 주소로 보낸 내 테스트 기록이 없습니다.</p>}
        {status.blocked && <button type="button" onClick={()=>check(true)}>테스트 수신거부 초기화</button>}
      </div>}
    </div>
  </details>;
}
