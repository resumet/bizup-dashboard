import type { CourseCostInput } from "./types";

export type InternalAdSpend = { google: number; meta: number };
export const adCostDefaults = {
  GOOGLE_AD: { name: "구글광고비", managerName: "구글", burden: "SHARED" },
  META_AD: { name: "메타광고비", managerName: "메타", burden: "SHARED" },
  AD_OPERATION: { name: "광고집행비", managerName: "엠리치컴퍼니", burden: "COMPANY" },
} as const;
export type AdCostCode = keyof typeof adCostDefaults;

export function adOperationAmount(spend: number) {
  const supply = Math.round(spend * 15 / 100);
  return supply + Math.round(supply / 10);
}

// A manual installment is already part of the source total. Register only its outstanding difference.
export function adCostAmounts(inputs: CourseCostInput[], spend: InternalAdSpend | null) {
  const manual = { GOOGLE_AD: 0, META_AD: 0, AD_OPERATION: 0 };
  let recordedMedia = 0;
  for (const input of inputs) {
    if (input.status === "CANCELED" || !Object.hasOwn(manual, input.categoryCode)) continue;
    const code = input.categoryCode as AdCostCode;
    if (code !== "AD_OPERATION") recordedMedia += input.grossAmount;
    if (input.calculationDetails?.kind !== "INTERNAL_AD") manual[code] += input.grossAmount;
  }
  const operationBase = spend
    ? Math.max(manual.GOOGLE_AD, spend.google) + Math.max(manual.META_AD, spend.meta)
    : recordedMedia;
  return {
    GOOGLE_AD: spend ? Math.max(0, spend.google - manual.GOOGLE_AD) : null,
    META_AD: spend ? Math.max(0, spend.meta - manual.META_AD) : null,
    AD_OPERATION: !spend && !inputs.some(input => input.categoryCode === "GOOGLE_AD" || input.categoryCode === "META_AD")
      ? null : Math.max(0, adOperationAmount(operationBase) - manual.AD_OPERATION),
  };
}
