import { toKoreaDate, toKoreaTime } from "./schedule";

export function buildChatRoomFormScript({
  courseId, courseName, webinarAt,
}: { courseId: string; courseName: string; webinarAt: string | null }) {
  const date = webinarAt && toKoreaDate(webinarAt);
  const schedule = webinarAt && date ? `\n특강 일정 · ${date} ${toKoreaTime(webinarAt)} (한국 시간)` : "";
  const description = `특강에서 궁금한 내용을 미리 남겨주세요.${schedule}`;

  return `function createChatRoomForm() {
  const title = ${JSON.stringify(`${courseName} 사전질문`)};
  const key = ${JSON.stringify(`bizup.chatRoom.${courseId}.`)};
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    // 같은 프로젝트에서 다시 실행하면 이 강의의 기존 파일을 사용합니다.
    const properties = PropertiesService.getScriptProperties();
    const formId = properties.getProperty(key + "form");
    const form = formId ? FormApp.openById(formId) : FormApp.create(title, false);
    if (!formId) properties.setProperty(key + "form", form.getId());

    if (!properties.getProperty(key + "ready")) {
      form.setDescription(${JSON.stringify(description)});
      form.setCollectEmail(false);
      form.setPublishingSummary(false);
      const text = form.getItems(FormApp.ItemType.TEXT)[0];
      const nickname = text ? text.asTextItem() : form.addTextItem();
      nickname.setTitle("단톡방 닉네임").setRequired(false);
      const paragraph = form.getItems(FormApp.ItemType.PARAGRAPH_TEXT)[0];
      const question = paragraph ? paragraph.asParagraphTextItem() : form.addParagraphTextItem();
      question.setTitle("특강에서 궁금한 점을 남겨 주세요.").setRequired(true);

      const sheetId = properties.getProperty(key + "sheet");
      const sheet = sheetId ? SpreadsheetApp.openById(sheetId) : SpreadsheetApp.create(title + " 응답");
      if (!sheetId) properties.setProperty(key + "sheet", sheet.getId());
      if (!sheet.getFormUrl()) form.setDestination(FormApp.DestinationType.SPREADSHEET, sheet.getId());
      if (form.getDestinationId() !== sheet.getId()) throw new Error("설문지의 응답 저장 위치를 확인해 주세요.");

      form.setPublished(true);
      form.setAcceptingResponses(true);
      properties.setProperty(key + "ready", "1");
    }
    const responses = SpreadsheetApp.openById(form.getDestinationId());
    console.log("사전질문 폼 · " + form.getPublishedUrl());
    console.log("응답 시트 · " + responses.getUrl());
  } finally {
    lock.releaseLock();
  }
}`;
}
