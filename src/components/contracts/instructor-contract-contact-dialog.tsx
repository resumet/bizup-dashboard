"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Loader2, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { normalizeInstructorPhone, type InstructorContractContact } from "@/lib/contracts/instructor-contract";

export function InstructorContractContactDialog({ contractId, contact, revision }: {
  contractId: string; contact: InstructorContractContact; revision: number;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [original, setOriginal] = useState({ contact, revision });
  const [draft, setDraft] = useState(contact);
  const [saving, setSaving] = useState(false);
  const changes = Object.fromEntries(Object.entries(draft).filter(([key, value]) => value !== original.contact[key as keyof InstructorContractContact]));
  const changed = Object.keys(changes).length > 0;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!changed || saving) return;
    setSaving(true);
    try {
      const response = await fetch("/api/contracts/" + contractId, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ revision: original.revision, changes }),
      });
      if (!response.ok) throw new Error((await response.json()).message || "강사 정보를 저장하지 못했습니다.");
      toast("강사 정보를 수정했습니다.");
      setOpen(false);
      router.refresh();
    } catch (error) {
      toast(error instanceof Error ? error.message : "강사 정보를 저장하지 못했습니다.", { tone: "error" });
    } finally {
      setSaving(false);
    }
  }

  return <Dialog open={open} onOpenChange={next => {
    if (saving) return;
    if (next) { setOriginal({ contact, revision }); setDraft(contact); }
    setOpen(next);
  }}>
    <DialogTrigger asChild><Button variant="outline" size="sm"><Pencil />강사 정보 수정</Button></DialogTrigger>
    <DialogContent className="sm:max-w-md" aria-describedby={undefined}>
      <DialogHeader><DialogTitle>강사 정보 수정</DialogTitle></DialogHeader>
      <form noValidate onSubmit={save} className="grid gap-4">
        <fieldset className="grid gap-4" disabled={saving}>
          <label className="grid gap-1.5 text-sm font-medium">강사명
            <Input value={draft.instructorName} maxLength={200} onChange={event => setDraft({ ...draft, instructorName: event.target.value })} />
          </label>
          <label className="grid gap-1.5 text-sm font-medium">전화번호
            <Input type="tel" value={draft.phone} maxLength={13} placeholder="010-0000-0000"
              onChange={event => setDraft({ ...draft, phone: normalizeInstructorPhone(event.target.value) })} />
          </label>
          <label className="grid gap-1.5 text-sm font-medium">이메일
            <Input type="email" value={draft.email} maxLength={320} onChange={event => setDraft({ ...draft, email: event.target.value })} />
          </label>
          <label className="grid gap-1.5 text-sm font-medium">주소
            <Input value={draft.address} maxLength={500} onChange={event => setDraft({ ...draft, address: event.target.value })} />
          </label>
        </fieldset>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={saving} onClick={() => setOpen(false)}>취소</Button>
          <Button type="submit" disabled={saving || !changed}>{saving && <Loader2 className="animate-spin" />}저장</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}
