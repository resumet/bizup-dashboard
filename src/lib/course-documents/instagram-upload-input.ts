import { z } from "zod";
import {
  courseDocumentDmMaterialSchema,
  courseDocumentDmMaterialUrlSchema,
  courseDocumentInstagramUrlSchema,
  courseDocumentMaterialPositionSchema,
} from "./materials";

export const instagramUploadLinkInput = z.object({
  action: z.literal("save-upload-links"),
  courseId: z.uuid(),
  position: courseDocumentMaterialPositionSchema,
  uploadedUrl: courseDocumentInstagramUrlSchema.optional(),
  dmMaterial: courseDocumentDmMaterialSchema.optional(),
  dmNotRequired: z.boolean().optional(),
}).transform(({ action, courseId, position, uploadedUrl, dmMaterial, dmNotRequired }, context) => {
  if (uploadedUrl === undefined && dmNotRequired === undefined) {
    context.addIssue({ code: "custom", message: "저장할 릴스 주소 또는 DM 없음 여부를 입력해 주세요." });
    return z.NEVER;
  }
  // Older editors resend the stored DM note. Preserve it if this reel needs no DM.
  const dmUrl = courseDocumentDmMaterialUrlSchema.safeParse(dmMaterial);
  if (dmMaterial !== undefined && !dmUrl.success && !dmNotRequired) {
    context.addIssue({ code: "custom", message: "올바른 HTTP 또는 HTTPS DM 자료 링크를 입력해 주세요." });
    return z.NEVER;
  }
  return { action, courseId, position, columns: {
    ...(uploadedUrl !== undefined ? { uploaded_url: uploadedUrl } : {}),
    ...(dmNotRequired !== undefined ? { dm_not_required: dmNotRequired } : {}),
    ...(dmUrl.success ? { dm_material: dmUrl.data } : {}),
  } };
});
