import {notFound} from "next/navigation";
import {z} from "zod";
import {DocumentRenderer} from "@/components/course-documents/document-renderer";
import {createAdminClient} from "@/lib/supabase/admin";
import {fullLetterSchema,liveUrl} from "@/lib/email-nurturing/full-letter";
import {contrast} from "@/lib/email-nurturing/letter-colors";
export const dynamic = "force-dynamic";
export const metadata={robots:{index:false,follow:false},referrer:"no-referrer"};
export default async function Letter({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<Record<string,string|string[]|undefined>>}){
 const {id}=await params;
 if(!z.uuid().safeParse(id).success)notFound();
 const {data,error}=await createAdminClient().from("email_full_letters").select("published").eq("id",id).maybeSingle();
 if(error)throw Error("레터를 불러오지 못했습니다.");
 const result=fullLetterSchema.safeParse(data?.published);
 if(!result.success)notFound();
 const {title,content,signup,label,color}=result.data;
 const href=liveUrl(signup,id,await searchParams);
 return <main className="email-letter mx-auto max-w-3xl bg-white px-5 py-10 text-slate-900 sm:px-8">
   <h1 className="mb-8 break-keep text-3xl font-bold leading-snug">{title}</h1>
   <DocumentRenderer blocks={content}/>
   {href && <a className="mt-10 block rounded-2xl px-4 py-5 text-center text-lg font-bold" style={{backgroundColor:color,color:contrast(color)}} href={href} rel="noreferrer">{label}</a>}
 </main>;
}
