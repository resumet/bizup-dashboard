import { walk, type Block } from "./codec";
import type { Save } from "./adapters";
import type { Photos } from "./media";
type RecordData = {
  revision: number;
  title: string;
  content: Block[];
  files: Map<string, File>;
};
function readWrite<T>(
  id: string,
  update?: (current?: RecordData) => RecordData,
) {
  return new Promise<T>((resolve, reject) => {
    const open = indexedDB.open("bizup-tiptap-test", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("draft");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result,
        tx = db.transaction("draft", update ? "readwrite" : "readonly");
      const store = tx.objectStore("draft");
      const get = store.get(id);
      let result: RecordData | undefined;
      get.onsuccess = () => {
        try {
          result = get.result;
          if (update) {
            result = update(result);
            store.put(result, id);
          }
        } catch (error) {
          reject(error);
          tx.abort();
        }
      };
      tx.oncomplete = () => {
        db.close();
        resolve(result as T);
      };
      tx.onabort = () => {
        db.close();
        reject(Error("브라우저 저장 공간을 확인해 주세요."));
      };
    };
  });
}
function images(blocks: Block[], replace: (url: string) => string) {
  for (const b of blocks) {
    if (b.type === "image") b.url = replace(b.url);
    if (b.type === "rich_text")
      walk(b.content, (n) => {
        if (n.type === "image" && n.attrs) n.attrs.src = replace(n.attrs.src);
      });
  }
}
export async function localDraft(id: string) {
  const record = await readWrite<RecordData | undefined>(id);
  let revision = record?.revision ?? 0;
  const files = record?.files ?? new Map<string, File>();
  return {
    title: record?.title ?? "",
    initial: record?.content ?? [],
    restore(photos: Photos) {
      const blocks = structuredClone(record?.content ?? []);
      const keys = new Map<string, string>();
      images(blocks, (url) => {
        const file = files.get(url);
        if (!file) return url;
        if (!keys.has(url)) {
          const key = photos.stage(file);
          photos.assets.get(key)!.url = url;
          keys.set(url, key);
        }
        return keys.get(url)!;
      });
      return blocks;
    },
    async upload(file: File) {
      const key = "https://draft.invalid/" + crypto.randomUUID();
      files.set(key, file);
      return key;
    },
    async write({ title, content }: Save, signal: AbortSignal) {
      signal.throwIfAborted();
      const referenced = new Map<string, File>();
      images(content, (url) => {
        if (files.has(url)) referenced.set(url, files.get(url)!);
        else if (url.startsWith("https://draft.invalid/"))
          throw Error("사진 파일이 없습니다.");
        return url;
      });
      await readWrite(id, (current) => {
        signal.throwIfAborted();
        if ((current?.revision ?? 0) !== revision)
          throw Error(
            "다른 탭에서 저장한 문서가 있습니다. 내용을 복사한 뒤 다시 열어 주세요.",
          );
        return { revision: revision + 1, title, content, files: referenced };
      });
      revision++;
    },
  };
}
