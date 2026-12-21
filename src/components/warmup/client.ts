import type {Campaign,Course} from "@/lib/warmup/model";
import type {Metrics} from "@/lib/warmup/report";

export type IndexData={rows:(Pick<Campaign,"id"|"course_id"|"slug"|"revision"|"status"|"scheduled_at"|"version"|"updated_at">&{title:string;metrics:Metrics})[];
  courses:Course[];permissions:{edit:boolean;export:boolean;questions:boolean};origin:string;ready:boolean};
export async function api<T>(path="",method="GET",body?:unknown):Promise<T>{
  const form=body instanceof FormData;
  const res=await fetch("/api/admin/warmup/campaigns"+path,{method,cache:"no-store",
    headers:{"x-warmup":"1",...(!form?{"Content-Type":"application/json"}:{})},body:form?body:JSON.stringify(body)});
  const value=await res.json();
  if(!res.ok)throw Error(value.error||"요청을 처리하지 못했습니다.");
  return value;
}
export const input="min-h-10 w-full min-w-0 rounded-lg border bg-background px-3 py-2 text-sm font-normal disabled:opacity-60";
export const box="rounded-xl border bg-card p-4 sm:p-5";
export const message=(error:unknown)=>error instanceof Error?error.message:"다시 시도해 주세요.";
export const table="w-full whitespace-nowrap text-left text-sm [&_th]:bg-muted/60 [&_th]:font-medium [&_th]:text-muted-foreground [&_th]:p-3 [&_td]:px-3 [&_td]:py-3 [&_tbody_tr]:border-t";
