export const STREAM_IMAGE_NAME = "stream-summary.webp";
export const STREAM_UPLOAD_LIMIT = 4 * 1024 * 1024;

export function streamImagePath(workspaceId: string, courseId: string) {
  return `${workspaceId}/${courseId}/${STREAM_IMAGE_NAME}`;
}
