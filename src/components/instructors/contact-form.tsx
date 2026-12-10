"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import type { Contact } from "@/lib/instructors/server";

const fields = [["name","이름","text"],["phone","전화번호","tel"],["email","이메일","email"],["address","주소","text"]] as const;
export function InstructorContactForm({ courseId, contact, revision }: { courseId:string;contact:Contact;revision:number }) {
  const [form,setForm]=useState(contact);
  const [saving,setSaving]=useState(false);
  const router=useRouter();
  const changes=Object.fromEntries(fields.filter(([key])=>form[key].trim()!==contact[key]).map(([key])=>[key,form[key].trim()]));
  return <form className="space-y-4 rounded-xl border bg-card p-5" onSubmit={async e=>{
    e.preventDefault();
    if (saving || !Object.keys(changes).length) return;
    setSaving(true);
    try {
      const r=await fetch(`/api/instructors/${courseId}`,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({revision,changes})});
      const body=await r.json();
      if (!r.ok) throw new Error(body.message);
      toast("강사 정보를 저장했습니다.");router.refresh();
    } catch(error) {toast(error instanceof Error ? error.message : "저장하지 못했습니다.",{tone:"error"});}
    finally {setSaving(false);}
  }}>
    <div className="flex items-center justify-between gap-2"><h2 className="font-semibold">강사 연락처</h2>
      <Button size="sm" type="submit" disabled={saving || !Object.keys(changes).length}>{saving?"저장 중":"저장"}</Button></div>
    <div className="grid gap-4 sm:grid-cols-2">{fields.map(([key,label,type])=><label key={key} className="grid gap-1.5 text-sm">
      {label}<Input type={type} value={form[key]} required={key==="name"} disabled={saving} onChange={e=>setForm({...form,[key]:e.target.value})}/>
    </label>)}</div>
  </form>;
}
