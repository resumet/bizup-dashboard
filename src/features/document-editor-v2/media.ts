import type { JSONContent } from "@tiptap/core";
import { walk, web } from "./codec";
import type { Upload } from "./adapters";
export function validate(file: File) {
  if (!["image/png", "image/webp", "image/jpeg"].includes(file.type))
    throw Error(file.name + " · JPG, PNG, WebP 사진만 가능합니다.");
  if (!file.size || file.size > 10485760)
    throw Error(file.name + " · 10 MiB 이하의 사진을 선택해 주세요.");
}
type Asset = {
  file?: File;
  load: () => Promise<File>;
  pending?: Promise<void>;
  error?: string;
  url?: string;
  preview?: string;
};
export class Photos {
  cards = new Set<Promise<void>>();
  listeners = new Set<() => void>();
  assets = new Map<string, Asset>();
  controller = new AbortController();
  get signal() {
    return this.controller.signal;
  }
  notify = () => this.listeners.forEach((f) => f());
  stage(input: File | (() => Promise<File>)) {
    const file = typeof input === "function" ? undefined : input;
    if (file) validate(file);
    const key = file
      ? URL.createObjectURL(file)
      : "blob:pending-" + crypto.randomUUID();
    const asset: Asset = {
      load: typeof input === "function" ? input : async () => input,
      preview: file ? key : undefined,
    };
    this.assets.set(key, asset);
    this.retry(key);
    return key;
  }
  retry(key: string) {
    const a = this.assets.get(key);
    if (!a || a.pending) return;
    a.error = undefined;
    a.pending = (async () => {
      try {
        const file = await a.load();
        validate(file);
        const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
        const signature = String.fromCharCode(...bytes);
        if (
          file.type === "image/png"
            ? !signature.startsWith("\x89PNG\r\n\x1a\n")
            : file.type === "image/jpeg"
              ? !signature.startsWith("\xff\xd8\xff")
              : !(signature.startsWith("RIFF") && signature.endsWith("WEBP"))
        )
          throw Error("사진 형식을 확인해 주세요.");
        const bitmap = await createImageBitmap(file);
        bitmap.close();
        if (this.signal.aborted) return;
        a.file = file;
        a.preview ??= URL.createObjectURL(file);
      } catch {
        a.error =
          "사진을 읽지 못했습니다. 다시 시도하거나 파일을 교체해 주세요.";
      }
    })().finally(() => {
      a.pending = undefined;
      if (!this.signal.aborted) this.notify();
    });
    this.notify();
  }
  async resolve(doc: JSONContent, upload: Upload) {
    const keys = new Set<string>();
    walk(doc, (n) => {
      if (n.type === "image" && !web(n.attrs?.src)) keys.add(n.attrs?.src);
    });
    for (const key of keys) {
      const a = this.assets.get(key);
      if (!a) throw Error("임시 사진을 다시 첨부해 주세요.");
      await a.pending;
      this.signal.throwIfAborted();
      if (!a.file) throw Error(a.error || "사진을 확인해 주세요.");
      if (a.url) continue;
      try {
        const url = await upload(a.file, this.signal);
        if (!web(url)) throw Error("사진 주소가 올바르지 않습니다.");
        a.url = url;
        a.error = undefined;
      } catch (e) {
        a.error = "사진을 저장하지 못했습니다.";
        this.notify();
        throw e;
      }
    }
    return this.substitute(doc, true);
  }
  substitute(input: JSONContent, final = false) {
    const copy = structuredClone(input);
    walk(copy, (n) => {
      if (n.type !== "image" || !n.attrs) return;
      const a = this.assets.get(n.attrs.src);
      if (a) n.attrs.src = (final ? a.url : a.preview) ?? n.attrs.src;
    });
    return copy;
  }
  dispose() {
    this.controller.abort();
    for (const a of this.assets.values())
      if (a.preview) URL.revokeObjectURL(a.preview);
    this.assets.clear();
  }
}
