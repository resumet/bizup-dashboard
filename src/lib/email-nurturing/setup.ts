import { z } from "zod";
import {
  contentSchema,
  dayTime,
  stages,
  validSchedule,
  welcome,
} from "./model";

const entry = z
  .object({
    step: z.enum(stages),
    version: z.iso.datetime({ offset: true }).nullable(),
    time: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
      .optional(),
    days: z.number().int().min(0).max(365).optional(),
    content: contentSchema.strict(),
  })
  .strict()
  .transform(({ step, version, content, days, time }, ctx) => {
    const fixed = dayTime(step);
    const schedule = {
      step,
      days: days ?? (fixed || step === "welcome" ? 0 : Number(step)),
      time: (time ?? fixed ?? "10:00") + ":00",
    };
    if (
      !validSchedule(schedule) ||
      (step === "welcome" &&
        (time || JSON.stringify(content) !== JSON.stringify(welcome)))
    ) {
      ctx.addIssue({
        code: "custom",
        message: "단계별 날짜·시간 또는 신청 완료 기본 문구를 확인하세요.",
      });
      return z.NEVER;
    }
    return { schedule, version, content };
  });

export const setupBatch = z
  .object({
    drafts: z
      .array(entry)
      .min(1)
      .max(stages.length)
      .refine(
        (rows) =>
          new Set(rows.map((row) => row.schedule.step)).size === rows.length,
        "한 단계는 한 번만 지정하세요.",
      ),
  })
  .strict();
