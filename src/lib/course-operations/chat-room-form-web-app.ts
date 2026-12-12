import { COURSE_SURVEY_APPS_SCRIPT } from "./chat-room-form-script";

export function buildChatRoomFormWebAppScript() {
  return `// 프로젝트 설정의 스크립트 속성에 BIZUP_FORM_SECRET을 등록한 뒤 웹 앱으로 배포하세요.
function doGet() {
  return ContentService.createTextOutput("비즈업 설문 웹 앱이 배포되어 있습니다.");
}

function doPost(event) {
  let request;
  try {
    const body = event.postData.contents;
    if (body.length > 65536) return jsonResponse_({ ok: false, code: "INVALID_REQUEST" });
    const envelope = JSON.parse(body);
    if (!hasValidSignature_(envelope)) return jsonResponse_({ ok: false, code: "UNAUTHORIZED" });
    request = JSON.parse(envelope.payload);
    if (!Number.isSafeInteger(request.timestamp) || Math.abs(Date.now() - request.timestamp) > 300000) {
      return jsonResponse_({ ok: false, code: "UNAUTHORIZED" });
    }
    if (request.action === "ping") return jsonResponse_({ ok: true });
    if (request.action !== "generate" || !validSurvey_(request)) {
      return jsonResponse_({ ok: false, code: "INVALID_REQUEST" });
    }
  } catch {
    return jsonResponse_({ ok: false, code: "INVALID_REQUEST" });
  }

  try {
    const links = createCourseSurvey_(request, false);
    return jsonResponse_({ ok: true, ...links });
  } catch (error) {
    console.error(error);
    return jsonResponse_({ ok: false, code: "GENERATION_FAILED" });
  }
}

function hasValidSignature_(envelope) {
  if (!envelope || typeof envelope.payload !== "string" ||
      typeof envelope.signature !== "string" || !/^[a-f0-9]{64}$/.test(envelope.signature)) return false;
  const secret = PropertiesService.getScriptProperties().getProperty("BIZUP_FORM_SECRET");
  if (!secret || secret.length < 32) return false;
  const digest = Utilities.computeHmacSha256Signature(envelope.payload, secret, Utilities.Charset.UTF_8);
  const expected = digest.map(byte => (byte & 255).toString(16).padStart(2, "0")).join("");
  let difference = 0;
  for (let index = 0; index < expected.length; index++) {
    difference |= expected.charCodeAt(index) ^ envelope.signature.charCodeAt(index);
  }
  return difference === 0;
}

function validSurvey_(request) {
  return typeof request.courseId === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(request.courseId) &&
    typeof request.title === "string" && request.title.trim().length > 0 &&
    typeof request.description === "string" && request.description.length <= 4000 &&
    Array.isArray(request.questions) && request.questions.length > 0 &&
    request.questions.every(question => question && typeof question.title === "string" &&
      typeof question.required === "boolean" &&
      (question.type === "text" || (question.type === "checkbox" &&
        Array.isArray(question.choices) && question.choices.length > 0 &&
        question.choices.every(choice => typeof choice === "string"))));
}

function jsonResponse_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}

${COURSE_SURVEY_APPS_SCRIPT}`;
}
