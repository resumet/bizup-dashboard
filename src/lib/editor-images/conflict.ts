export function isDeletedEditorImageError(error: unknown): error is { code: "PT409"; message: string } {
  return typeof error === "object" && error !== null
    && "code" in error && error.code === "PT409"
    && "message" in error && error.message === "이미 삭제된 첨부 이미지입니다. 파일을 다시 첨부해 주세요.";
}
