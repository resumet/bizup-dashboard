import "server-only";
import { createHash } from "node:crypto";

export function grantHash(kind: "ticket" | "session", value: string) {
  return createHash("sha256")
    .update("email-ai:" + kind + ":" + value)
    .digest("hex");
}
export function cookieName(courseId: string) {
  return "__Secure-bizup-email-" + courseId;
}
