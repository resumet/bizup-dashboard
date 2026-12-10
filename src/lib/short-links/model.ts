import { z } from "zod";
import { ISSUABLE_COURSE_LINKS, type IssuableCourseLinkField } from "./types";

export const typeKeySchema = z.string().regex(/^[a-z][a-z0-9_]{0,63}$/);
const validUrl = z.string().trim().url().max(2000);
export const reviewTokenSchema = z.string().min(1).max(8192).refine(
  value => Array.from(value).every(char => char.charCodeAt(0) >= 32 && char.charCodeAt(0) !== 127),
);
export const courseFieldLinkRequest = z.object({
  course_id: z.string().uuid(),
  field: z.enum(Object.keys(ISSUABLE_COURSE_LINKS) as IssuableCourseLinkField[]),
  destination_url: validUrl.pipe(z.string().refine(value => {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password;
  })),
  idempotencyKey: z.string().uuid(),
  reviewToken: reviewTokenSchema.optional(),
}).strict();
export type CourseFieldLinkRequest = z.input<typeof courseFieldLinkRequest>;

export const shortLinkTypesSchema = z.object({ types: z.array(z.object({
  key: typeKeySchema, label: z.string().min(1).max(120), active: z.boolean(),
  slots: z.array(z.object({ key: typeKeySchema, label: z.string().min(1) })).nullable().optional(),
})) }).refine(({ types }) => new Set(types.map(item => item.key)).size === types.length);

export const shortLinkResultSchema = z.object({
  short_url: validUrl.pipe(z.string().refine(value => {
    const url = new URL(value);
    return url.origin === "https://bizup.im" && !url.username && !url.password;
  })),
  existing: z.boolean(),
});
export const shortLinkDuplicateResponseSchema = z.object({
  code: z.literal("DUPLICATE_DESTINATION"),
  message: z.string(),
  reviewToken: reviewTokenSchema,
});
