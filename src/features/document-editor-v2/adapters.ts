import type { Block } from "./codec";
import { web, uuid } from "./codec";
export const rollout = {
  campaign: false,
  guide: false,
  admin: false,
  external: false,
  contract: false,
} as const;
type Target =
  | { mode: "campaign" | "admin"; course: string }
  | { mode: "guide"; id: string }
  | { mode: "external"; token: string }
  | { mode: "contract" };
export type Save = {
  title: string;
  content: Block[];
  auto: boolean;
  status: "draft" | "published";
  leadGateAfterBlockId: string | null;
};
export type Writer = (s: Save, signal: AbortSignal) => Promise<void>;
export type Upload = (file: File, signal: AbortSignal) => Promise<string>;

export async function accepted(response: Response) {
  if (response.status === 401 || response.status === 403)
    throw Error("인증이 만료되었거나 권한이 없습니다.");
  if (response.status === 409)
    throw Error(
      "변경 충돌이 발생했습니다. 다른 창에서 변경한 내용을 확인해 주세요.",
    );
  if (!response.ok)
    throw Error("서버가 요청을 처리하지 못했습니다. 다시 시도해 주세요.");
  return response;
}
export function uploader(target: Target): Upload {
  return async (file, signal) => {
    const body = new FormData();
    body.set("file", file);
    const headers = new Headers();
    let path: string;
    switch (target.mode) {
      case "campaign":
        path = "/api/admin/warmup/campaigns/image";
        headers.set("x-warmup", "1");
        body.set("course", target.course);
        break;
      case "guide":
        path = "/api/guide-pages/" + encodeURIComponent(target.id) + "/images";
        break;
      case "contract":
        path = "/api/contracts/images";
        break;
      case "external":
        path = "/api/write/" + encodeURIComponent(target.token) + "/images";
        break;
      case "admin":
        path = "/api/instagram-management/images";
        body.set("courseId", target.course);
    }
    const { url } = await (
      await accepted(
        await fetch(path, { method: "POST", body, headers, signal }),
      )
    ).json();
    if (!web(url)) throw Error("사진 저장 주소를 받지 못했습니다.");
    return url;
  };
}
export function ownedPath(src: string, guideId?: string) {
  if (!guideId || !web(src)) return null;
  const url = new URL(src);
  const prefix = "/api/guide-pages/" + guideId + "/images/";
  return url.origin === location.origin &&
    url.pathname.startsWith(prefix) &&
    uuid.test(url.pathname.slice(prefix.length))
    ? url.pathname
    : null;
}
export async function remoteImage(url: string, signal: AbortSignal) {
  if (!web(url)) throw Error("사진 주소를 확인해 주세요.");
  const response = await accepted(
    await fetch("/api/guide-pages/photo-editor-source", {
      method: "POST",
      body: JSON.stringify({ url }),
      headers: { "Content-Type": "application/json" },
      signal,
    }),
  );
  const blob = await response.blob();
  return new File([blob], "사진." + blob.type.split("/")[1], {
    type: blob.type,
  });
}
export async function replaceOwned(
  src: string,
  id: string,
  file: File,
  signal: AbortSignal,
) {
  const path = ownedPath(src, id);
  if (!path) throw Error("이 안내 페이지 소유의 사진이 아닙니다.");
  const body = new FormData();
  body.set("file", file);
  await accepted(await fetch(path, { method: "PUT", body, signal }));
  return location.origin + path + "?editor=" + Date.now();
}
async function post(
  path: string,
  data: object,
  signal: AbortSignal,
  method = "POST",
) {
  return (
    await accepted(
      await fetch(path, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
        signal,
      }),
    )
  ).json();
}
export function adminWriter(documentId: string): Writer {
  return async ({ title, content, status, leadGateAfterBlockId }, signal) => {
    const data = { title, content, status, leadGateAfterBlockId };
    await post(
      "/api/instagram-management",
      {
        action: "save-document",
        documentId,
        document: { ...data, leadGateEnabled: !!data.leadGateAfterBlockId },
      },
      signal,
    );
  };
}
export function externalWriter(
  token: string,
  initial: { id: string } | { position: number },
) {
  let id = "id" in initial ? initial.id : null;
  const path = "/api/write/" + encodeURIComponent(token);
  const write: Writer = async ({ title, content }, signal) => {
    // This server allocates a material by position first. Retries then PATCH the same id.
    if (!id) {
      const result = await post(
        path,
        { ...initial, action: "start-material" },
        signal,
      );
      if (!uuid.test(result.id)) throw Error("문서 번호를 받지 못했습니다.");
      id = result.id;
    }
    await post(path, { documentId: id, title, content }, signal, "PATCH");
  };
  return { write, destination: () => (id ? path.slice(4) + "/" + id : null) };
}
type Reading = { id: string; title: string; content: Block[] };
export function campaignWriter(
  id: string,
  current: () => Reading[],
  save: (list: Reading[]) => Promise<void>,
): Writer {
  return async ({ title, content }) => {
    const list = current(),
      item = { id, title, content };
    await save(
      list.some((r) => r.id === id)
        ? list.map((r) => (r.id === id ? item : r))
        : [...list, item],
    );
  };
}
export function contractWriter(
  save: (content: Block[], auto: boolean) => Promise<void>,
): Writer {
  return ({ content, auto }) => save(content, auto);
}
export function guideWriter(
  save: (title: string, content: Block[]) => Promise<void>,
): Writer {
  return ({ title, content }) => save(title, content);
}
export async function linkInfo(url: string, signal: AbortSignal) {
  const result = await post(
    "/api/guide-pages/link-preview",
    { url },
    AbortSignal.any([signal, AbortSignal.timeout(8000)]),
  );
  if (!result.title && !result.description && !web(result.imageUrl))
    throw Error();
  return {
    title: String(result.title || url).slice(0, 300),
    description: String(result.description || "").slice(0, 500),
    imageUrl: web(result.imageUrl) ? result.imageUrl : null,
  };
}
