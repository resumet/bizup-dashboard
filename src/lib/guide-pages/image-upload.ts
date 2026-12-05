import { prepareCourseDocumentImage } from "@/lib/course-documents/image";
import { GuideError } from "./server";

export async function readGuideImage(request: Request) {
  const file = (await request.formData()).get("file");
  if (!(file instanceof File)) throw new GuideError("이미지를 선택해 주세요.", 400);
  return prepareCourseDocumentImage(file).catch((error: Error) => { throw new GuideError(error.message, 400); });
}
