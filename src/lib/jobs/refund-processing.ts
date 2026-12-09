import { z } from "zod";

export const refundProcessingSchema = z.object({
  reason: z.string().trim().max(2000),
  method: z.string().trim().max(100),
  bank: z.string().trim().max(100),
  date: z.union([z.literal(""), z.iso.date()]),
}).strict();

export type RefundProcessingDetails = z.infer<typeof refundProcessingSchema>;

export const emptyRefundProcessing: RefundProcessingDetails = {
  reason: "",
  method: "",
  bank: "",
  date: "",
};
