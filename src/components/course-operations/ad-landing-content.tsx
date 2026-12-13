/* eslint-disable @next/next/no-img-element -- Operator-uploaded artwork keeps its original aspect ratio. */
import { Button } from "@/components/ui/button";
import { marketingText } from "@/lib/course-ad-landings/model";

export function AdLandingContent({name,images,notice,ready,action,selectedImage}:{
  name:string; images:string[]; notice:string; ready:boolean; action?:string; selectedImage?:string | null;
}) {
  return <article className="mx-auto w-full max-w-2xl bg-background">
    <h1 className="p-5 text-2xl font-bold">{name}</h1>
    {images.map((url,index)=><img key={url} src={url} alt={name + " 상세 이미지 " + (index+1).toLocaleString("ko-KR")}
      className={url === selectedImage ? "block w-full bg-blue-200 p-2 outline-2 -outline-offset-2 outline-blue-500" : "block w-full"} />)}
    {notice && <p className="whitespace-pre-wrap break-words px-5 py-4">{notice}</p>}
    <form method="post" action={action} className="space-y-3 border-t p-5">
      {ready && <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="marketing" disabled={!action} className="mt-1"/>{marketingText}</label>}
      <Button type="submit" disabled={!action || !ready} className="w-full bg-[#fee500] text-black hover:bg-[#f5db00]">{ready ? "카카오톡으로 신청하기" : "카카오 신청 준비 중"}</Button>
    </form>
  </article>;
}
