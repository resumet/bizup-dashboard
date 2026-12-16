import type { StandardField } from "@/lib/import/contract";
import type { LinkedStudentValues } from "./linked-student";

import type { RefundProcessingDetails } from "./refund-processing";

export type RosterRow = {
  id: string;
  paymentCompletedAt?: string;
  sourceRowNumber: number;
  normalizedPhone: string;
  isDuplicate: boolean;
  groupChatJoined: boolean;
  isExtraParticipant: boolean;
  isManuallyAdded: boolean;
  memo: string;
  values: Record<StandardField, string> & LinkedStudentValues & Partial<Record<"paymentMethod" | "paymentId" | "paymentAmount" | "originalPaymentAmount" | "rs" | "orderRecordKey" | "orderStatus" | "refundStudentName" | "refundStudentPhone" | "refundPaymentAmount" | "refundFraction" | "refundAmount" | "refundApplicationDate" | "refundReason" | "refundReasonDetail" | "refundSource" | "refundedAt" | "refundedBy", string>> & { cashReceiptIssued?: boolean; cashReceiptNumber?: string; partialRefunded?: boolean; refundProcessing?: RefundProcessingDetails };
};

export type RosterFilters = {
  keyword: string;
  courseName: string;
  optionName: string;
  source: string;
  adMedia: string;
  groupChat: "all" | "notJoined";
};

export type RosterSort = "original" | "nameAsc" | "nameDesc" | "paymentDesc";

export type LinkedCourseOptionInvite = {
  optionName: string;
  entryCode: string;
  linkName: string;
};

export const EMPTY_ROSTER_FILTERS: RosterFilters = {
  keyword: "",
  courseName: "",
  optionName: "",
  source: "",
  adMedia: "",
  groupChat: "all",
};
