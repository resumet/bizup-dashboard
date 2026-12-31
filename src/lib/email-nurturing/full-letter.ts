import {z} from "zod";
import {courseDocumentContentSchema,courseDocumentTitleSchema} from "@/lib/course-documents/validation";
import {signupBase} from "@/lib/course-ad-landings/model";
export const fullLetterSchema = z.object({
  title:courseDocumentTitleSchema,
  content:courseDocumentContentSchema,
  label:z.string().trim().min(1).max(100),
  color:z.string().regex(/^#[a-f0-9]{6}$/i),
  signup:z.string().trim().max(2048).refine(value=>!value || !!signupBase(value),"비즈업클래스 무료강의 신청 주소를 입력하세요."),
});
export type FullLetter = z.infer<typeof fullLetterSchema>;
export type SavedLetter = {id:string;draft:FullLetter;live:boolean;updated_at:string};
export function readingUrl(root:string,id:string) {
  const url=new URL("/public/letters/"+id,root);
  url.search=new URLSearchParams({src:"email",utm_source:"bizupclass",utm_medium:"email",utm_campaign:"letter_"+id,utm_content:"bottom"}).toString();
  return url.href;
}
export function liveUrl(input:string, id:string, query:Record<string,string|string[]|undefined>) {
  if (!signupBase(input)) return "";
  const url=new URL(input);
  const defaults={src:"email",utm_source:"bizupclass",utm_medium:"email",utm_campaign:"letter_"+id,utm_content:"bottom"};
  for(const [key,fallback] of Object.entries(defaults)){
    const value=query[key];
    url.searchParams.set(key,typeof value==="string" && value ? value.slice(0,160):fallback);
  }
  if(typeof query.bizup_click_id==="string" && z.uuid().safeParse(query.bizup_click_id).success) url.searchParams.set("bizup_click_id",query.bizup_click_id);
  url.searchParams.set("auto_click","true");
  return url.href;
}
