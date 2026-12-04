"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import type { RequiredPhoneSalesContact } from "@/lib/free-students/phone-sales";
import { formatPhoneSalesPhone } from "@/lib/phone-sales/jobs";

const endpoint = "/api/admin/required-phone-sales-contacts";

export function RequiredPhoneSalesContacts() {
  const [contacts, setContacts] = useState<RequiredPhoneSalesContact[]>([]);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true); setLoadError("");
      try {
        const response = await fetch(endpoint, { cache: "no-store", signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || "필수 포함 명단을 불러오지 못했습니다.");
        if (!controller.signal.aborted) setContacts(data);
      } catch (error) {
        if (!controller.signal.aborted) setLoadError(error instanceof Error ? error.message : "명단 조회 실패");
      } finally { if (!controller.signal.aborted) setLoading(false); }
    }
    void load();
    return () => controller.abort();
  }, [attempt]);

  async function save(method: "POST" | "DELETE", contact: RequiredPhoneSalesContact) {
    setSaving(true);
    try {
      const res = await fetch(endpoint, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(contact) });
      if (!res.ok) throw new Error((await res.json()).message || "명단을 변경하지 못했습니다.");
      if (method === "POST") {
        const added: RequiredPhoneSalesContact = await res.json();
        setContacts(list => [...list, added]);
        setName(""); setPhone("");
        toast("필수 포함 명단에 추가했습니다.");
      } else {
        setContacts(list => list.filter(row => row.phone !== contact.phone));
        toast("필수 포함 명단에서 삭제했습니다.");
      }
    } catch (error) { toast(error instanceof Error ? error.message : "명단을 변경하지 못했습니다.", { tone: "error" }); }
    finally { setSaving(false); }
  }

  return <Card><CardHeader><CardTitle>전화세일즈 목록 필수 포함 명단</CardTitle></CardHeader>
    <CardContent className="space-y-4">
      <form onSubmit={event => { event.preventDefault(); void save("POST", { name, phone }); }}>
        <fieldset disabled={loading || saving || !!loadError} className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1 text-sm">이름<Input required maxLength={100} value={name} onChange={e => setName(e.target.value)} /></label>
          <label className="grid gap-1 text-sm">전화번호<Input type="tel" required placeholder="010-0000-0000" value={phone} onChange={e => setPhone(e.target.value)} /></label>
          <Button type="submit">추가</Button>
        </fieldset>
      </form>
      {loadError ? <div role="alert" className="flex items-center gap-2 text-sm">{loadError}<Button size="sm" variant="outline" onClick={() => setAttempt(n => n + 1)}>다시 시도</Button></div>
        : loading ? <p className="text-sm text-muted-foreground">명단을 불러오는 중…</p>
        : contacts.length ? <ul className="divide-y">{contacts.map(row => <li key={row.phone} className="flex flex-wrap items-center gap-3 py-2 text-sm">
          <span>{row.name}</span><span className="tabular-nums">{formatPhoneSalesPhone(row.phone)}</span>
          <Button size="sm" variant="outline" className="ml-auto" disabled={saving} aria-label={`${row.name} 삭제`}
            onClick={() => void save("DELETE", row)}>삭제</Button>
        </li>)}</ul> : <p className="text-sm text-muted-foreground">등록된 연락처가 없습니다.</p>}
    </CardContent>
  </Card>;
}
