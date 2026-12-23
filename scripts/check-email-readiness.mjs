import { resolveMx, resolveTxt } from "node:dns/promises";
import {
  SESv2Client,
  GetAccountCommand,
  GetConfigurationSetEventDestinationsCommand,
  GetEmailIdentityCommand,
} from "@aws-sdk/client-sesv2";

const domain = "bizupclass.com";
const region = "ap-northeast-2";
const config = "bizup-email";
const requirements = [];
function check(item, ok, note = "") {
  requirements.push({
    item,
    status: ok === null ? "미확인" : ok ? "확인" : "설정 필요",
    note,
  });
}
async function records(name, type) {
  try {
    if (type === "MX")
      return (await resolveMx(name)).filter(
        (r) => r.exchange && r.exchange !== ".",
      );
    return (await resolveTxt(name)).map((row) => row.join(""));
  } catch (e) {
    return ["ENODATA", "ENOTFOUND"].includes(e.code) ? [] : null;
  }
}
const [mx, spf, dmarc] = await Promise.all([
  records(domain, "MX"),
  records(domain, "TXT"),
  records("_dmarc." + domain, "TXT"),
]);
check("수신용 MX", mx && mx.length > 0, "실제 회신함은 별도로 확인");
check(
  "도메인 SPF",
  spf && spf.filter((s) => /^v=spf1(?:\s|$)/i.test(s)).length === 1,
);
check(
  "DMARC",
  dmarc &&
    dmarc.filter(
      (s) =>
        /^v=DMARC1\s*;/i.test(s) &&
        /(?:^|;)\s*p=(?:none|quarantine|reject)\s*(?:;|$)/i.test(s),
    ).length === 1,
);
if (!process.argv.includes("--ses")) {
  check("SES 계정 및 구성 세트", null, "승인된 읽기 권한으로 --ses 옵션 사용");
} else {
  const client = new SESv2Client({ region, maxAttempts: 1 });
  async function inspect(name, command, validate) {
    try {
      validate(await client.send(command));
    } catch (e) {
      check(name, null, e.name);
    }
  }
  await inspect("SES 운영 승인", new GetAccountCommand({}), (a) => {
    check("SES 운영 승인", !!a.ProductionAccessEnabled);
    check("계정 발송 허용", !!a.SendingEnabled);
    const q = a.SendQuota;
    const rate = Number(process.env.EMAIL_PER_SECOND || 1);
    const remaining = Math.max(
      0,
      (q?.Max24HourSend ?? 0) - (q?.SentLast24Hours ?? 0),
    );
    check(
      "일일 발송 여유",
      remaining > 0,
      remaining.toLocaleString("ko-KR") + "건",
    );
    check(
      "초당 발송 한도",
      rate > 0 && rate <= (q?.MaxSendRate ?? 0),
      (q?.MaxSendRate ?? 0).toLocaleString("ko-KR") + "건/초",
    );
  });
  await inspect(
    "발신 도메인",
    new GetEmailIdentityCommand({ EmailIdentity: domain }),
    (d) => {
      check("발신 도메인", !!d.VerifiedForSendingStatus);
      check(
        "DKIM",
        d.DkimAttributes?.Status === "SUCCESS" &&
          !!d.DkimAttributes.SigningEnabled,
      );
      if (d.MailFromAttributes?.MailFromDomain)
        check(
          "사용자 지정 MAIL FROM",
          d.MailFromAttributes.MailFromDomainStatus === "SUCCESS",
        );
    },
  );
  await inspect(
    "SES 이벤트",
    new GetConfigurationSetEventDestinationsCommand({
      ConfigurationSetName: config,
    }),
    (s) => {
      const targets =
        s.EventDestinations?.filter(
          (x) => x.Enabled && x.EventBridgeDestination?.EventBusArn,
        ) ?? [];
      const types = new Set(targets.flatMap((t) => t.MatchingEventTypes ?? []));
      const missing = [
        "SEND",
        "DELIVERY",
        "BOUNCE",
        "COMPLAINT",
        "REJECT",
        "RENDERING_FAILURE",
      ].filter((k) => !types.has(k));
      check("SES 이벤트", !missing.length, missing.join(", "));
    },
  );
  client.destroy();
}
console.table(requirements);
if (requirements.some((row) => row.status !== "확인")) process.exitCode = 1;
