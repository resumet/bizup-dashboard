import {notFound} from "next/navigation";
import {getPublicData} from "../../../../backend";
import {Challenge} from "@/components/warmup/challenge";
import type {PublicCampaign} from "@/lib/warmup/model";

export const metadata={title:"7일 챌린지 | 비즈업클래스",robots:{index:false,follow:false}};
export default async function Page({params}:{params:Promise<{slug:string;day?:string[]}>}){
  const {slug,day}=await params;
  if(!/^[a-z0-9-]{2,64}$/.test(slug)||day&&!/^day\/[1-7]$/.test(day.join("/")))notFound();
  const campaign=await getPublicData<PublicCampaign>("warmup/"+slug);
  if(!campaign)notFound();
  return <main className="min-h-dvh bg-slate-50">
    <Challenge campaign={campaign} initialDay={day?Number(day[1]):undefined}/>
  </main>;
}
