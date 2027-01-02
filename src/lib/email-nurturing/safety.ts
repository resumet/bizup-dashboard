import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

export class DeliveryBlocked extends Error {
  constructor(readonly status: "held" | "excluded", reason: string) {
    super(reason);
  }
}

export async function safetyCheck(recipient: string | null = null) {
  try {
    const { data, error } = await createAdminClient().rpc("email_safety_check", { recipient });
    if (!error && (data === "allow" || data === "excluded" || data === "held")) return data;
  } catch {
    // A missing policy or unavailable database must never allow a send.
  }
  return "stopped";
}

export async function requireSafety(recipient: string) {
  const result = await safetyCheck(recipient);
  if (result === "excluded") throw new DeliveryBlocked("excluded", "수신 차단 또는 제외 도메인입니다.");
  if (result === "held") throw new DeliveryBlocked("held", "반송 이력 또는 Gmail 전달 이력 미확인으로 보류했습니다.");
  if (result !== "allow") throw new DeliveryBlocked("held", "전체 이메일 발송이 중지되었습니다.");
}
