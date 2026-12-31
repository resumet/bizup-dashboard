import "server-only";
import { z } from "zod";
import { completionVariables, templates, MissingChatLink, type messageInfo } from "./notification-content";

async function readTemplate(path: "templates/detail" | "send-templates/search" | "send-templates/detail", params: Record<string,string>) {
  const response = await fetch("https://api.shoong.kr/" + path, {
    method: "POST", cache: "no-store", signal: AbortSignal.timeout(8000),
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + process.env.SHOONG_API_KEY },
    body: JSON.stringify(params),
  });
  if (!response.ok) throw new Error("template");
  return (await response.json()).data;
}

export async function previewCompletion(channel: keyof typeof templates, info: ReturnType<typeof messageInfo>, templateCode = templates[channel]) {
  const vars: Record<string, string> = completionVariables(channel, "테스트", info);
  const fill = (text: string) => text.replace(/#\{([^}]+)\}/gu, (match, key) => Object.hasOwn(vars, key) ? vars[key] : match);
  try {
    const senderKey = process.env.SHOONG_SENDER_KEY;
    if (!senderKey || !process.env.SHOONG_API_KEY) throw new Error("credentials");
    if (channel === "alimtalk") {
      const talk = z.object({ templateTitle: z.string().nullish(), templateContent: z.string(),
        inspectionStatus: z.literal("APR"), status: z.literal("A"), block: z.literal(false), dormant: z.literal(false),
        templateImageUrl: z.string().nullish(),
        buttons: z.array(z.object({ name: z.string(), linkMo: z.string().nullish() })).nullish() })
        .parse(await readTemplate("templates/detail", { senderKey, templateCode }));
      const button = talk.buttons?.find(item => item.linkMo?.includes("#{링크명}") && fill(item.linkMo) === info.링크명);
      if (!button && !talk.templateContent.includes("#{링크명}")) throw new MissingChatLink(channel, templateCode);
      if (talk.templateImageUrl) throw new Error("image");
      return { title: fill(talk.templateTitle ?? ""), body: fill(talk.templateContent), button: button?.name ?? null, link: info.링크명 };
    }
    const rows = z.array(z.object({ templateCode: z.string(), templateId: z.string() }))
      .parse(await readTemplate("send-templates/search", { keyword: templateCode, senderKey, templateType: "LMS" }));
    const row = rows.find(item => item.templateCode === templateCode);
    if (!row) throw new Error("template");
    const { content: { lms } } = z.object({ templateCode: z.literal(templateCode), isAdvertise: z.literal(false),
      content: z.object({ lms: z.object({ subject: z.string(), message: z.string() }) }) })
      .parse(await readTemplate("send-templates/detail", { templateId: row.templateId }));
    if (!lms.message.includes("#{링크명}")) throw new MissingChatLink(channel, templateCode);
    return { title: fill(lms.subject), body: fill(lms.message).trim(), button: null, link: info.링크명 };
  } catch (error) {
    if (error instanceof MissingChatLink) throw error;
    throw new Error("슝에서 신청 완료 템플릿을 불러오지 못했습니다. 템플릿과 연결 설정을 확인해 주세요.");
  }
}
