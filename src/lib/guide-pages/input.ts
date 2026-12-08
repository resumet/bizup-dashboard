import { z } from "zod";
import { courseDocumentTitleSchema, saveCourseDocumentSchema } from "@/lib/course-documents/validation";

export type GuideMode = "rich" | "html";
export const guideHtmlLimit = 1_000_000;
const shared = {
  version: z.number().int().nonnegative(),
  shareCard: z.object({
    title: z.string().trim().max(200), description: z.string().trim().max(500),
    imagePath: z.string().max(150).nullable(),
  }).optional(),
};
export const guideInput = z.union([
  saveCourseDocumentSchema.extend({ ...shared, mode: z.literal("rich").default("rich") }).strict()
    .refine(value => value.content.length > 0, "문서 본문을 입력해 주세요."),
  z.strictObject({
    ...shared, mode: z.literal("html"), title: courseDocumentTitleSchema,
    html: z.string().max(guideHtmlLimit).refine(value => !!value.trim(), "HTML 본문을 입력해 주세요."),
  }),
]);
