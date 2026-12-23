import {notFound,redirect} from "next/navigation";
import {Manager} from "@/components/warmup/manager";
import {access,AdminError} from "@/lib/warmup/admin";

export default async function Page({searchParams}:{searchParams:Promise<{courseId?:string}>}){
  const {courseId}=await searchParams;
  await access().catch(error=>{
    if(error instanceof AdminError&&error.status===401)redirect("/login");
    if(error instanceof AdminError&&error.status===403)notFound();
    throw error;
  });
  return <main className="mx-auto w-full max-w-[1720px] px-4 py-7 lg:px-8"><Manager key={courseId} initialCourseId={courseId}/></main>;
}
