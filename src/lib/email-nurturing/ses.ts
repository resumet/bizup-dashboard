import "server-only";
import {
  SESv2Client,
  SendEmailCommand,
  GetAccountCommand,
} from "@aws-sdk/client-sesv2";
import { link } from "./model";
import type { renderMail } from "./render";
const address = "bizupclass@bizupclass.com";
const client = new SESv2Client({ region: "ap-northeast-2", maxAttempts: 1 });
export const origin = () =>
  link(
    process.env.EMAIL_PUBLIC_ORIGIN || "https://bizup-dashboard.vercel.app",
  ).replace(/\/$/, "");
export function configured() {
  const env = process.env;
  return !!(
    env.AWS_ACCESS_KEY_ID &&
    env.AWS_SECRET_ACCESS_KEY &&
    env.SES_FROM_EMAIL === address &&
    env.SES_CONFIGURATION_SET === "bizup-email" &&
    env.EMAIL_SENDER_CONTACT &&
    env.EMAIL_PUBLIC_ORIGIN &&
    env.EMAIL_EVENT_SECRET &&
    env.EMAIL_EVENT_SECRET.length >= 32
  );
}
export function live() {
  return (
    configured() &&
    process.env.EMAIL_LIVE === "true" &&
    process.env.VERCEL_ENV === "production"
  );
}
export async function capacity() {
  if (!live()) return { batch: 0, remaining: 0 };
  const account = await client.send(new GetAccountCommand({}));
  const quota = account.SendQuota;
  if (!account.ProductionAccessEnabled || !account.SendingEnabled || !quota)
    return { batch: 0, remaining: 0 };
  const remaining = Math.max(
    0,
    Math.floor((quota.Max24HourSend || 0) - (quota.SentLast24Hours || 0)),
  );
  const batch = Math.max(
    0,
    Math.floor(
      Math.min(
        50,
        Number(process.env.EMAIL_PER_SECOND || 1),
        quota.MaxSendRate || 0,
        remaining,
      ),
    ),
  );
  return { batch: Number.isFinite(batch) ? batch : 0, remaining };
}
export async function sendMail(
  to: string,
  mail: Awaited<ReturnType<typeof renderMail>>,
  id?: string,
) {
  if (!configured() || (id && !live()))
    throw new Error("SES 발송 설정이 필요합니다.");
  const result = await client.send(
    new SendEmailCommand({
      FromEmailAddress: "비즈업클래스 <" + address + ">",
      ReplyToAddresses: [address],
      Destination: { ToAddresses: [to] },
      ConfigurationSetName: "bizup-email",
      EmailTags: [{ Name: "job", Value: id || "test" }],
      Content: {
        Simple: {
          Subject: {
            Data: (!id || id.startsWith("test-") ? "[테스트] " : "") + mail.subject,
            Charset: "UTF-8",
          },
          Headers: id
            ? [
                {
                  Name: "List-Unsubscribe",
                  Value: "<" + mail.unsubscribe + ">",
                },
                {
                  Name: "List-Unsubscribe-Post",
                  Value: "List-Unsubscribe=One-Click",
                },
              ]
            : [],
          Body: {
            Html: { Data: mail.html, Charset: "UTF-8" },
            Text: { Data: mail.text, Charset: "UTF-8" },
          },
        },
      },
    }),
  );
  if (!result.MessageId) throw new Error("SES 수락 여부 미확인");
  return result.MessageId;
}
