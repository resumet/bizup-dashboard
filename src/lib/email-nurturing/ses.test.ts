import test from "node:test";
import assert from "node:assert/strict";
import {
  SESv2Client,
  SendEmailCommand,
  GetEmailAddressInsightsCommand,
  GetAccountCommand,
} from "@aws-sdk/client-sesv2";

test(
  "SES 수락, 광고 헤더, 발송 차단과 남은 승인량을 모의 검증한다",
  { skip: !process.execArgv.includes("--conditions=react-server") },
  async (t) => {
    const original = process.env;
    process.env = {
      ...original,
      AWS_ACCESS_KEY_ID: "test",
      AWS_SECRET_ACCESS_KEY: "test",
      SES_FROM_EMAIL: "bizupclass@bizupclass.com",
      SES_CONFIGURATION_SET: "bizup-email",
      EMAIL_PUBLIC_ORIGIN: "https://test.invalid",
      EMAIL_EVENT_SECRET: "x".repeat(32),
      EMAIL_SENDER_CONTACT: "테스트",
      EMAIL_LIVE: "false",
      VERCEL_ENV: "production",
      EMAIL_PER_SECOND: "10",
      NEXT_PUBLIC_SUPABASE_URL: "https://local.invalid",
      SUPABASE_SERVICE_ROLE_KEY: "test",
    };
    t.after(() => {
      process.env = original;
    });
    const sends: SendEmailCommand[] = [];
    let verdict = "HIGH";
    let policy = "allow";
    t.mock.method(globalThis, "fetch", async () => Response.json(policy));
    t.mock.method(SESv2Client.prototype, "send", async (command: unknown) => {
      if (command instanceof GetEmailAddressInsightsCommand) {
        if (verdict === "error") throw new Error("unavailable");
        if (verdict === "trip") { policy = "stopped"; verdict = "HIGH"; }
        return { MailboxValidation: { IsValid: { ConfidenceVerdict: verdict } } };
      }
      if (command instanceof GetAccountCommand)
        return {
          ProductionAccessEnabled: true,
          SendingEnabled: true,
          SendQuota: {
            Max24HourSend: 500,
            SentLast24Hours: 497,
            MaxSendRate: 7,
          },
        };
      assert.ok(command instanceof SendEmailCommand);
      sends.push(command);
      return { MessageId: "accepted-" + sends.length };
    });
    const { sendMail, capacity } = await import("./ses");
    const mail = {
      subject: "(광고) 테스트",
      preview: "미리보기 문구",
      html: "<p>안녕하세요</p>",
      text: "안녕하세요",
      links: [],
      unsubscribe: "https://test.invalid/optout",
    };
    await assert.rejects(sendMail("customer@example.org", mail, "job"), /설정/);
    assert.deepEqual(await capacity(), { batch: 0, remaining: 0 });
    assert.equal(await sendMail("admin@example.org", mail), "accepted-1");
    assert.deepEqual(sends[0].input.Destination?.ToAddresses, [
      "admin@example.org",
    ]);
    assert.equal(
      sends[0].input.Content?.Simple?.Subject?.Data,
      "[테스트] (광고) 테스트",
    );
    process.env.EMAIL_LIVE = "true";
    assert.deepEqual(await capacity(), { batch: 3, remaining: 3 });
    assert.equal(
      await sendMail("customer@example.org", mail, "job"),
      "accepted-2",
    );
    const request = sends[1].input;
    assert.equal(
      request.FromEmailAddress,
      "비즈업클래스 <bizupclass@bizupclass.com>",
    );
    assert.equal(request.ConfigurationSetName, "bizup-email");
    assert.deepEqual(request.EmailTags, [{ Name: "job", Value: "job" }]);
    assert.equal(
      request.Content?.Simple?.Headers?.[0].Value,
      "<https://test.invalid/optout>",
    );
    assert.equal(
      request.Content?.Simple?.Headers?.[1].Value,
      "List-Unsubscribe=One-Click",
    );
    for (const value of ["MEDIUM", "LOW", "", "error", "trip"]) {
      verdict = value;
      await assert.rejects(sendMail("admin@example.org", mail), { status: value === "LOW" ? "excluded" : "held" });
    }
    await assert.rejects(sendMail("customer@example.org", mail, "job"), { status: "held" });
    assert.equal(sends.length, 2);
  },
);
