import { formatKoreaWeekday, toKoreaDate, toKoreaTime } from "./schedule";

export type ChatRoomFormContext = {
  courseName: string;
  webinarAt: string | null;
  instructorName?: string | null;
};

export function buildDefaultChatRoomFormIntroduction({ courseName, webinarAt, instructorName }: ChatRoomFormContext) {
  const topic = courseName.trim() || "이번 무료특강";
  const greeting = instructorName?.trim() ? `안녕하세요, ${instructorName.trim()} 강사입니다. 🙌` : "안녕하세요! 무료특강에서 만나 뵙게 되어 반갑습니다. 🙌";
  const paragraphs = [
    greeting,
    `‘${topic}’에 대해 어떤 점이 궁금하신가요? 처음 시작할 때 막막했던 부분이나 실제로 해 보면서 생긴 질문을 남겨 주세요.`,
    "보내주신 질문을 바탕으로 특강에서 사례와 함께 답변드리겠습니다.",
  ];
  const date = webinarAt && toKoreaDate(webinarAt);
  if (date && webinarAt) {
    const [year, month, day] = date.split("-").map(Number);
    paragraphs.push(`📅 무료특강 일정\n${year}년 ${month}월 ${day}일(${formatKoreaWeekday(webinarAt)}) ${toKoreaTime(webinarAt)} (한국 시간)`);
  }
  return paragraphs.join("\n\n");
}

type FormQuestion = {
  title: string;
  type: "text" | "checkbox";
  required: boolean;
  helpText?: string;
  choices?: string[];
};

export function getChatRoomFormQuestions(courseName: string): FormQuestion[] {
  return [
    { title: "이름", type: "text", required: false },
    { title: "현재 직업은 무엇인가요?", helpText: "예를 들어 직장인, 주부, 자영업자, 프리랜서 등으로 적어 주세요.", type: "text", required: true },
    { title: "연령대를 선택해 주세요.", type: "checkbox", required: true,
      choices: ["10대", "20대", "30대", "40대", "50대", "60대", "70대 이상"] },
    { title: "현재 하고 있는 부업이 있나요?", type: "text", required: true },
    { title: `‘${courseName.trim() || "이번 무료특강"}’에 대해 무엇이 궁금하신가요?`, type: "text", required: true },
    { title: "개인정보 수집 및 이용에 동의하시나요?", type: "checkbox", required: true, choices: ["네"],
      helpText: "비즈업클래스는 이름(선택), 직업, 연령대, 부업 현황, 사전질문을 수집해 특강을 준비하고 질문에 답변하는 데 사용합니다.\n\n수집한 정보는 수집일로부터 1년간 보관하며, 동의를 철회하면 지체 없이 파기합니다. 동의를 거부할 수 있으며, 이 경우 사전질문을 제출할 수 없습니다." },
  ];
}

export function buildChatRoomFormScript(input: ChatRoomFormContext & { courseId: string; formIntroduction?: string; formTitle?: string }) {
  const { courseId, courseName } = input;
  const settings = {
    courseId,
    title: input.formTitle?.trim() || `${courseName} 사전질문`,
    description: input.formIntroduction ?? buildDefaultChatRoomFormIntroduction(input),
    questions: getChatRoomFormQuestions(courseName),
  };
  return `function createChatRoomForm() {
  return createCourseSurvey_(${JSON.stringify(settings, null, 2)}, true);
}

${COURSE_SURVEY_APPS_SCRIPT}`;
}

export const COURSE_SURVEY_APPS_SCRIPT = `function createCourseSurvey_(settings, updateDescription) {
  const { courseId, title, description, questions } = settings;
  const key = "bizup.chatRoom." + courseId + ".";
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    // 같은 프로젝트에서 다시 실행하면 이 강의의 기존 파일을 사용합니다.
    const properties = PropertiesService.getScriptProperties();
    const formId = properties.getProperty(key + "form");
    const form = formId ? FormApp.openById(formId) : FormApp.create(title, false);
    if (!formId) properties.setProperty(key + "form", form.getId());
    const ready = properties.getProperty(key + "ready");
    if (!ready || updateDescription) form.setDescription(description);

    if (!ready) {
      form.setCollectEmail(false);
      form.setPublishingSummary(false);
      const existingItems = form.getItems();
      questions.forEach((question, index) => {
        const existing = existingItems[index];
        const checkbox = question.type === "checkbox";
        const expectedType = checkbox ? FormApp.ItemType.CHECKBOX : FormApp.ItemType.TEXT;
        if (existing && (existing.getType() !== expectedType || (existing.getTitle() && existing.getTitle() !== question.title))) {
          throw new Error("기존 설문의 문항 구성이 다릅니다. 새 설문을 만들려면 새 프로젝트에서 실행해 주세요.");
        }
        let item;
        if (checkbox) {
          item = existing ? existing.asCheckboxItem() : form.addCheckboxItem();
          item.setChoiceValues(question.choices);
        } else {
          item = existing ? existing.asTextItem() : form.addTextItem();
        }
        item.setTitle(question.title).setRequired(question.required);
        if (question.helpText) item.setHelpText(question.helpText);
      });

      const sheetId = properties.getProperty(key + "sheet");
      const sheet = sheetId ? SpreadsheetApp.openById(sheetId) : SpreadsheetApp.create(title + " 응답");
      if (!sheetId) properties.setProperty(key + "sheet", sheet.getId());
      if (!sheet.getFormUrl()) form.setDestination(FormApp.DestinationType.SPREADSHEET, sheet.getId());
      if (form.getDestinationId() !== sheet.getId()) throw new Error("설문지의 응답 저장 위치를 확인해 주세요.");

      form.setPublished(true);
      form.setAcceptingResponses(true);
      properties.setProperty(key + "ready", "1");
    }
    const respondentUrl = form.getPublishedUrl();
    const responseSheetUrl = SpreadsheetApp.openById(form.getDestinationId()).getUrl();
    let shortRespondentUrl = null;
    console.log("참가자용 설문 원본 주소 · " + respondentUrl);
    try {
      shortRespondentUrl = form.shortenFormUrl(respondentUrl);
      console.log("참가자용 설문 단축 주소 · " + shortRespondentUrl);
    } catch {
      console.warn("설문 주소를 단축하지 못했습니다. 원본 주소를 사용하거나 같은 프로젝트에서 다시 실행해 주세요.");
    }
    console.log("운영자용 응답 시트 · " + responseSheetUrl);
    const links = { respondentUrl, shortRespondentUrl, responseSheetUrl };
    if (updateDescription) return links;
    return { ...links, formTitle: form.getTitle(), formIntroduction: form.getDescription() || "" };
  } finally {
    lock.releaseLock();
  }
}`;
