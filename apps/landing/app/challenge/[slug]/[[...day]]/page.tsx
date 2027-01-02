import {notFound} from "next/navigation";
import {getPublicData} from "../../../../backend";
import {Challenge} from "@/components/warmup/challenge";
import {ReadingArticle} from "@/components/warmup/reading";
import type {Metadata} from "next";
import {cache} from "react";
import {campaignShare,safeUrl,type PublicCampaign,type PublicReading} from "@/lib/warmup/model";
import {ArrowLeft} from "lucide-react";
import {z} from "zod";

type Props={params:Promise<{slug:string;day?:string[]}>};
const loadCampaign=cache((slug:string)=>getPublicData<PublicCampaign>("warmup/"+slug));
export async function generateMetadata({params}:Props):Promise<Metadata>{
  const {slug}=await params;
  const robots={index:false,follow:false};
  const campaign=/^[a-z0-9-]{2,64}$/.test(slug)?await loadCampaign(slug):null;
  if(!campaign)return {title:"7일 챌린지 | 비즈업클래스",robots};
  const {title,description,image}=campaignShare(campaign);
  const images=safeUrl(image)?[image]:[];
  return {title,description,robots,
    openGraph:{title,description,images,type:"website",locale:"ko_KR",siteName:"비즈업클래스"},
    twitter:{card:images.length?"summary_large_image":"summary",title,description,images}};
}
export default async function Page({params}:Props){
  const {slug,day}=await params;
  if(!/^[a-z0-9-]{2,64}$/.test(slug))notFound();
  if(day?.length===2&&day[0]==="read"&&z.uuid().safeParse(day[1]).success){
    const reading=await getPublicData<PublicReading>("warmup/"+slug+"/read/"+day[1]);
    if(!reading)notFound();
    const back="/challenge/"+slug+"/day/"+reading.day;
    return <main className="mx-auto min-h-dvh max-w-[680px] bg-background px-5 py-6 sm:px-8">
      <a className="inline-flex min-h-10 items-center gap-1 text-sm font-medium text-blue-700" href={back}>
        <ArrowLeft size={16}/> D-{reading.day} 미션으로
      </a>
      <ReadingArticle reading={reading}/>
      <a href={back} className="mt-5 flex min-h-12 items-center justify-center rounded-xl bg-blue-700 font-semibold text-white">D-{reading.day} 미션으로 돌아가기</a>
    </main>;
  }
  if(day&&!/^day\/[1-7]$/.test(day.join("/")))notFound();
  const campaign=await loadCampaign(slug);
  if(!campaign)notFound();
  return <main className="min-h-dvh bg-slate-50">
    <Challenge campaign={campaign} initialDay={day?Number(day[1]):undefined}/>
  </main>;
}
