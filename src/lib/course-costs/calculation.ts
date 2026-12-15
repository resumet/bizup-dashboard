import type {
  CourseCostBurden,
  CourseCostInput,
  CourseCostTaxType,
} from "./types";
import { parseCourseCostCalculationDetails } from "./calculation-details";
import { youtubeAppearanceFeeName, youtubeAppearanceFeeTotals } from "./youtube-appearance-fee";
import { youtubeRsCostName, youtubeRsTotals } from "./youtube-rs";
import { adCostDefaults } from "./internal-ad";
import { instagramAgencyCost } from "./instagram-agency";

export function calculateTax(grossAmount: number, taxType: CourseCostTaxType) {
  const gross = Number.isSafeInteger(grossAmount) ? grossAmount : 0;
  if (taxType !== "TAXABLE") return { grossAmount: gross, supplyAmount: gross, vatAmount: 0 };
  const supplyAmount = Math.round(gross / 1.1);
  return { grossAmount: gross, supplyAmount, vatAmount: gross - supplyAmount };
}

export function calculateBurden(
  grossAmount: number,
  burdenType: CourseCostBurden,
  companyShareRate = 50,
) {
  const gross = Math.round(grossAmount);
  if (burdenType === "COMPANY") {
    return { companyShareRate: 100, instructorShareRate: 0, companyShareAmount: gross, instructorShareAmount: 0 };
  }
  if (burdenType === "INSTRUCTOR") {
    return { companyShareRate: 0, instructorShareRate: 100, companyShareAmount: 0, instructorShareAmount: gross };
  }
  if (burdenType === "UNCLASSIFIED") {
    return { companyShareRate: 0, instructorShareRate: 0, companyShareAmount: 0, instructorShareAmount: 0 };
  }
  const companyRate = Math.min(100, Math.max(0, companyShareRate));
  const companyShareAmount = Math.round(gross * companyRate / 100);
  return {
    companyShareRate: companyRate,
    instructorShareRate: 100 - companyRate,
    companyShareAmount,
    instructorShareAmount: gross - companyShareAmount,
  };
}

export function courseCostDatabaseValues(value: unknown, operation: "create" | "update" = "update") {
  const input = parseCourseCostInput(value, operation);
  const tax = calculateTax(input.grossAmount, input.taxType);
  const burden = calculateBurden(input.grossAmount, input.burdenType, input.companyShareRate);
  return {
    category_code: input.categoryCode,
    name: input.name,
    burden_type: input.burdenType,
    manager_user_id: input.managerUserId,
    manager_name: input.managerName,
    gross_amount: tax.grossAmount,
    supply_amount: tax.supplyAmount,
    vat_amount: tax.vatAmount,
    paid_date: input.paidDate || null,
    status: input.status,
    company_share_rate: burden.companyShareRate,
    instructor_share_rate: burden.instructorShareRate,
    company_share_amount: burden.companyShareAmount,
    instructor_share_amount: burden.instructorShareAmount,
    ...(input.calculationDetails ? { calculation_details: input.calculationDetails } : {}),
  };
}

export function burdenTypePatch(
  burdenType: Exclude<CourseCostBurden, "UNCLASSIFIED">,
): Pick<CourseCostInput, "burdenType" | "companyShareRate" | "instructorShareRate"> {
  if (burdenType === "COMPANY") {
    return { burdenType, companyShareRate: 100, instructorShareRate: 0 };
  }
  if (burdenType === "INSTRUCTOR") {
    return { burdenType, companyShareRate: 0, instructorShareRate: 100 };
  }
  return { burdenType, companyShareRate: 50, instructorShareRate: 50 };
}

const BURDENS = new Set<CourseCostBurden>(["COMPANY", "INSTRUCTOR", "SHARED", "UNCLASSIFIED"]);
const STATUSES = new Set(["PLANNED", "PAID", "CANCELED"]);

function todayInSeoul() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function calculationDetailsForOperation(value: unknown, operation: "create" | "update") {
  const details = parseCourseCostCalculationDetails(value);
  if (operation === "create" && details?.kind === "YOUTUBE_RS") {
    const channels = details.channels.filter(channel => channel.payers.some(payer => payer.included));
    if (channels.length !== 1 || channels[0].rsPercent === null) {
      throw new Error("RS 비율과 결제자를 확인한 뒤 채널별로 등록해 주세요.");
    }
    return { ...details, channels };
  }
  if (operation !== "create" || details?.kind !== "YOUTUBE_APPEARANCE_FEE") return details;
  const channels = details.channels.filter(channel => channel.included);
  if (channels.length !== 1 || channels[0].appearanceFee === null) {
    throw new Error("유튜브 출연료는 금액을 입력한 출연 건별로 등록해 주세요.");
  }
  return { ...details, channels };
}

export function parseCourseCostInput(value: unknown, operation: "create" | "update" = "update"): CourseCostInput {
  const input = typeof value === "object" && value !== null ? value as Record<string, unknown> : {};
  const calculationDetails = calculationDetailsForOperation(input.calculationDetails, operation);
  if (calculationDetails?.kind === "INSTAGRAM_AGENCY" && input.categoryCode !== "INSTAGRAM_AGENCY") {
    throw new Error("인스타그램 대행 수량은 인스타그램 대행비에만 입력할 수 있습니다.");
  }
  if (calculationDetails?.kind === "INTERNAL_AD" && !Object.hasOwn(adCostDefaults, String(input.categoryCode))) {
    throw new Error("내부광고 연동 비용 항목이 올바르지 않습니다.");
  }
  const isYoutubeRs = calculationDetails?.kind === "YOUTUBE_RS";
  const isYoutubeAppearanceFee = calculationDetails?.kind === "YOUTUBE_APPEARANCE_FEE";
  const name = isYoutubeRs
    ? youtubeRsCostName(calculationDetails)
    : isYoutubeAppearanceFee
      ? youtubeAppearanceFeeName(calculationDetails)
      : typeof input.name === "string" ? input.name.trim() : "";
  const managerName = isYoutubeRs
    ? "유튜브"
    : isYoutubeAppearanceFee
      ? "시스템노바"
      : typeof input.managerName === "string" ? input.managerName.trim() : "";
  const requestedBurden = input.burdenType as CourseCostBurden;
  const burdenType = requestedBurden === "UNCLASSIFIED" ? "COMPANY" : requestedBurden;
  const requestedStatus = String(input.status);
  const autoCompleted = (isYoutubeRs || isYoutubeAppearanceFee) && requestedStatus === "PLANNED";
  const status = autoCompleted ? "PAID" : requestedStatus;
  let grossAmount = Number(input.grossAmount);
  if (isYoutubeRs) grossAmount = youtubeRsTotals(calculationDetails).feeAmount;
  if (isYoutubeAppearanceFee) grossAmount = youtubeAppearanceFeeTotals(calculationDetails).finalAmount;
  if (calculationDetails?.kind === "INSTAGRAM_AGENCY") grossAmount = instagramAgencyCost(calculationDetails.quantity).grossAmount;
  if (!name || name.length > 100) throw new Error("비용 이름은 1~100자로 입력해 주세요.");
  if (!managerName || managerName.length > 100) throw new Error("담당자를 입력해 주세요.");
  if (!BURDENS.has(requestedBurden)) throw new Error("비용 구분을 확인해 주세요.");
  if (!STATUSES.has(status)) throw new Error("비용 상태를 확인해 주세요.");
  if (!Number.isSafeInteger(grossAmount) || (grossAmount < 0 && burdenType !== "SHARED")) throw new Error("정산금액은 공동부담일 때만 음수를 사용할 수 있습니다.");
  const requestedPaidDate = typeof input.paidDate === "string" ? input.paidDate.trim() : "";
  const paidDate = autoCompleted && !/^\d{4}-\d{2}-\d{2}$/u.test(requestedPaidDate)
    ? todayInSeoul()
    : requestedPaidDate;
  if (status === "PAID" && !/^\d{4}-\d{2}-\d{2}$/u.test(paidDate)) throw new Error("지급완료 비용은 지급연월일이 필요합니다.");
  const companyRate = Number(input.companyShareRate);
  if (burdenType === "SHARED" && (!Number.isFinite(companyRate) || companyRate < 0 || companyRate > 100)) {
    throw new Error("회사 부담률은 0~100%여야 합니다.");
  }
  return {
    categoryCode: isYoutubeRs
      ? "YOUTUBE_RS"
      : isYoutubeAppearanceFee
        ? "YOUTUBE_FIXED"
        : typeof input.categoryCode === "string" ? input.categoryCode.trim().slice(0, 50) || "CUSTOM" : "CUSTOM",
    name,
    burdenType,
    managerUserId: typeof input.managerUserId === "string" && input.managerUserId ? input.managerUserId : null,
    managerName,
    grossAmount,
    taxType: "TAXABLE",
    paidDate: status === "PLANNED" ? "" : paidDate,
    status: status as CourseCostInput["status"],
    evidenceRequired: false,
    evidenceNeedsReview: false,
    evidenceTypes: [],
    otherEvidenceType: "",
    companyShareRate: burdenType === "SHARED" ? companyRate : burdenType === "COMPANY" ? 100 : 0,
    instructorShareRate: burdenType === "SHARED" ? 100 - companyRate : burdenType === "INSTRUCTOR" ? 100 : 0,
    includeInSettlement: true,
    note: "",
    calculationDetails,
    version: Number.isSafeInteger(Number(input.version)) ? Number(input.version) : undefined,
  };
}
