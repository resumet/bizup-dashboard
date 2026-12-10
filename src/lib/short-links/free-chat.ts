import { z } from "zod";
import { courseFieldLinkRequest, shortLinkResultSchema } from "./model";

export const freeChatSlotSchema = z.enum(["chat", "youtube", "zoom"]);
export type FreeChatSlot = z.infer<typeof freeChatSlotSchema>;

export const freeChatStateSchema = z.object({
  shortUrl: shortLinkResultSchema.shape.short_url,
  activeSlot: freeChatSlotSchema,
  slots: z.record(freeChatSlotSchema, courseFieldLinkRequest.shape.destination_url.nullable()),
}).refine(state => state.slots[state.activeSlot] !== null);
export type FreeChatState = z.infer<typeof freeChatStateSchema>;
