import "server-only";
import { createHash } from "node:crypto";

export function warmupHash(kind: "ticket" | "session", token: string) {
  return createHash("sha256")
    .update("warmup-ai:" + kind + ":" + token)
    .digest("hex");
}
