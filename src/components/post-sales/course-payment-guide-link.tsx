import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
export type PaymentGuideLink = { url: string; enabled: boolean; failed: boolean };

export function CoursePaymentGuideLink({ url, enabled, failed }: PaymentGuideLink) {
  return <div className="grid min-w-0 gap-2">
    <Label htmlFor="course-payment-guide-url">결제 안내 링크</Label>
    <div className="flex min-w-0 items-center gap-2">
      <Input id="course-payment-guide-url" className="h-10 min-w-0 flex-1 bg-slate-100 dark:bg-slate-800" readOnly value={url}
        placeholder={failed ? "주소를 불러오지 못했습니다." : "사후 세일즈 페이지를 공개하면 생성됩니다."} />
      {url && enabled ? <Button asChild variant="outline">
        <a href={url} target="_blank" rel="noopener noreferrer">바로가기</a>
      </Button> : <Button type="button" variant="outline" disabled>{url ? "공개 중지" : "바로가기"}</Button>}
    </div>
  </div>;
}
