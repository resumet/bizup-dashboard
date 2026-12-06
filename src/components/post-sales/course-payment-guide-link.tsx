import type { CourseLinkAddress } from "@/components/course-operations/course-link-table";

export type PaymentGuideLink = { url: string; enabled: boolean; failed: boolean };

export function paymentGuideAddress({ url, enabled, failed }: PaymentGuideLink): CourseLinkAddress {
  return {
    id: "course-payment-guide-url",
    value: url,
    openDisabled: !enabled,
    placeholder: failed ? "주소를 불러오지 못했습니다." : "사후 세일즈 페이지를 공개하면 생성됩니다.",
    status: url && !enabled ? "공개 중지" : undefined,
  };
}
