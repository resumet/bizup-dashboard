import "server-only";
import { fetchAdminCoursePage } from "./course-page";

export type SystemNovaStudent = { name: string; phone: string; email: string };

const formatError = "시스템노바 어드민의 수강생 목록을 확인하지 못했습니다. 다시 시도해 주세요.";
const studentsChunk = /\/courses\/(?:%5BcourseId%5D|\[courseId\])\/students\/page[-.]/iu;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function studentField(value: unknown): string {
  if (value === null || value === "$undefined") return "";
  if (typeof value !== "string") throw new Error(formatError);
  return (value.startsWith("$$") ? value.slice(1) : value).trim();
}

function readStudent(row: unknown, courseId: string): SystemNovaStudent {
  if (!isRecord(row) || !isRecord(row.course) || typeof row.course.id !== "string" ||
      row.course.id.toLowerCase() !== courseId.toLowerCase() || typeof row.enrollmentId !== "string") {
    throw new Error(formatError);
  }
  return { name: studentField(row.username), phone: studentField(row.phone), email: studentField(row.email) };
}

// Flight model/import records end in a newline, but long text records use a byte length
// and can be followed immediately by a model on the same line.
function* flightRecords(text: string) {
  const bytes = Buffer.from(text);
  let offset = 0;
  while (offset < bytes.length) {
    const colon = bytes.indexOf(58, offset);
    const id = colon < 0 ? "" : bytes.toString("ascii", offset, colon);
    if (!/^[a-f\d]+$/iu.test(id)) throw new Error(formatError);
    const start = colon + 1;
    if (bytes[start] === 84) { // T<hexadecimal byte length>,<text>
      const comma = bytes.indexOf(44, start + 1);
      const length = comma < 0 ? "" : bytes.toString("ascii", start + 1, comma);
      if (!/^[a-f\d]+$/iu.test(length)) throw new Error(formatError);
      offset = comma + 1 + Number.parseInt(length, 16);
      if (offset > bytes.length) throw new Error(formatError);
      continue;
    }
    const newline = bytes.indexOf(10, start);
    const end = newline < 0 ? bytes.length : newline;
    yield { id, body: bytes.toString("utf8", start, end) };
    offset = end + 1;
  }
}

function flightJson(text: string): unknown {
  try { return JSON.parse(text); }
  catch { throw new Error(formatError); }
}

export function parseSystemNovaStudents(text: string, courseId: string): SystemNovaStudent[] {
  const components = new Set<string>();
  const models: string[] = [];
  for (const { id, body } of flightRecords(text)) {
    if (body.startsWith("I[") && body.includes("DownloadCSVButton")) {
      const entry = flightJson(body.slice(1));
      if (Array.isArray(entry) && entry[2] === "DownloadCSVButton" && Array.isArray(entry[1])
        && entry[1].some(chunk => typeof chunk === "string" && studentsChunk.test(chunk))) {
        components.add(`$L${id}`);
      }
    } else if ((body.startsWith("[") || body.startsWith("{")) && body.includes('"data"')) {
      models.push(body);
    }
  }

  // The download button receives the full roster, even when the table shows ten rows.
  for (const model of models) {
    if (![...components].some(component => model.includes(`"${component}"`))) continue;
    const pending = [flightJson(model)];
    let data: unknown;
    let matchesCourse = false;
    while (pending.length) {
      const node = pending.pop();
      if (Array.isArray(node)) {
        if (node[0] === "$" && isRecord(node[3])) {
          const props = node[3];
          if (components.has(node[1]) && "data" in props) data = props.data;
          if (typeof props.courseId === "string" && props.courseId.toLowerCase() === courseId.toLowerCase()) matchesCourse = true;
          pending.push(props.children);
        } else {
          for (const child of node) pending.push(child);
        }
      } else if (isRecord(node)) {
        for (const value of Object.values(node)) pending.push(value);
      }
    }
    if (Array.isArray(data) && (data.length || matchesCourse)) return data.map(row => readStudent(row, courseId));
  }
  throw new Error(formatError);
}

export async function fetchSystemNovaStudents(courseId: string, request: typeof fetch = fetch): Promise<SystemNovaStudent[]> {
  const { text } = await fetchAdminCoursePage(courseId, "students", request);
  return parseSystemNovaStudents(text, courseId);
}
