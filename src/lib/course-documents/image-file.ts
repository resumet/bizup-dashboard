const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);

export function validateCourseDocumentImageFile(file: Pick<File, "type" | "size">) {
  if (!allowedTypes.has(file.type)) throw new Error("JPG, PNG, WEBP 이미지만 업로드할 수 있습니다.");
  if (file.size > 10 * 1024 * 1024) throw new Error("이미지는 10MB까지 업로드할 수 있습니다.");
}
