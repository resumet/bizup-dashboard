import "server-only";
import { createSign } from "node:crypto";
import { toKoreaDate } from "./schedule";

const SHARED_DRIVE = "0AFFTxUqZJAVlUk9PVA";
const TEMPLATE = "1Vusq2Mu3TTsv8KaXAgzF2y8lFW7LFczq4Tcb7ccYzWk";
const FOLDER = "application/vnd.google-apps.folder";
const SHEET = "application/vnd.google-apps.spreadsheet";
const SUBFOLDERS = [
  "01_프로필사진", "02_이전강의자료", "03_무료강의PPT", "04_무료강의영상",
  "05_무료웨비나선물", "06_매출자료(수익인증)", "07_강의영상", "08_상세페이지", "09_수강생후기",
];

export function materialsFolderName(course: {
  name: string; instructor_name: string; free_webinar_at: string | null; cohort: string;
}) {
  const date = toKoreaDate(course.free_webinar_at || "").replaceAll("-", "");
  const cohort = course.cohort?.trim().replace(/기$/u, "").trim();
  if (!date || !course.name?.trim() || !course.instructor_name?.trim() || !cohort) {
    throw new Error("무료 웨비나 날짜, 강사명, 강의명, 기수를 먼저 저장해 주세요.");
  }
  return [date, course.instructor_name.trim(), course.name.trim(), cohort + "기"].join("-");
}

export async function materialsDriveToken() {
  const credentials = process.env.GOOGLE_DRIVE_SERVICE_ACCOUNT_JSON;
  if (!credentials) throw new Error("관리자가 Google Drive 서비스 계정을 연결한 뒤 사용할 수 있습니다.");
  const endpoint = "https://oauth2.googleapis.com/token";
  let assertion: string;
  try {
    const { client_email, private_key } = JSON.parse(credentials);
    const now = Math.floor(Date.now() / 1000);
    const encode = (data: object) => Buffer.from(JSON.stringify(data)).toString("base64url");
    const payload = encode({ alg: "RS256", typ: "JWT" }) + "." + encode({
      iss: client_email, scope: "https://www.googleapis.com/auth/drive",
      aud: endpoint, iat: now, exp: now + 3600,
    });
    assertion = payload + "." + createSign("RSA-SHA256").update(payload).sign(private_key, "base64url");
  } catch {
    throw new Error("Google Drive 서비스 계정 설정을 확인해 주세요.");
  }
  const response = await fetch(endpoint, {
    method: "POST", cache: "no-store", signal: AbortSignal.timeout(10000),
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
  });
  const body = await response.json();
  if (!response.ok || !body.access_token) throw new Error("Google Drive 서비스 계정 인증에 실패했습니다.");
  return String(body.access_token);
}

type DriveFile = { id: string; name: string; mimeType: string; webViewLink?: string; appProperties?: { courseTemplate?: string } };

export async function provisionMaterialsDrive(courseId: string, name: string, token: string, request = fetch) {
  async function api<T>(path: string, params: Record<string, string>, body?: object): Promise<T> {
    const query = new URLSearchParams({ ...params, supportsAllDrives: "true" });
    const response = await request(`https://www.googleapis.com/drive/v3/files${path}?${query}`, {
      method: body ? "POST" : "GET", cache: "no-store", signal: AbortSignal.timeout(18000),
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) {
      throw new Error(response.status === 403 || response.status === 404
        ? "공유 드라이브의 폴더 생성 권한과 원본 시트의 복사 권한을 확인해 주세요."
        : "Google Drive 요청을 완료하지 못했습니다. 드라이브 생성을 다시 눌러 주세요.");
    }
    return response.json() as Promise<T>;
  }

  const fields = "id,name,mimeType,webViewLink,appProperties";
  async function list(q: string) {
    const files: DriveFile[] = [];
    let pageToken = "";
    do {
      const page = await api<{ files: DriveFile[]; nextPageToken?: string }>("", {
        corpora: "drive", driveId: SHARED_DRIVE, includeItemsFromAllDrives: "true",
        q: q + " and trashed = false", fields: `nextPageToken,files(${fields})`,
        pageSize: "100", ...(pageToken ? { pageToken } : {}),
      });
      files.push(...page.files);
      pageToken = page.nextPageToken || "";
    } while (pageToken);
    return files;
  }

  const [existing] = await list(`'${SHARED_DRIVE}' in parents and mimeType = '${FOLDER}' and appProperties has { key='courseId' and value='${courseId}' }`);
  const folder = existing ?? await api<DriveFile>("", { fields }, {
    name, mimeType: FOLDER, parents: [SHARED_DRIVE], appProperties: { courseId },
  });
  const children = await list(`'${folder.id}' in parents`);
  for (const subfolder of SUBFOLDERS) {
    if (children.some(file => file.mimeType === FOLDER && file.name === subfolder)) continue;
    await api("", { fields: "id" }, { name: subfolder, mimeType: FOLDER, parents: [folder.id] });
  }
  if (!children.some(file => file.mimeType === SHEET && file.appProperties?.courseTemplate === TEMPLATE)) {
    await api(`/${TEMPLATE}/copy`, { fields: "id" }, {
      name: folder.name, parents: [folder.id], appProperties: { courseTemplate: TEMPLATE },
    });
  }
  return folder.webViewLink || `https://drive.google.com/drive/folders/${folder.id}`;
}
