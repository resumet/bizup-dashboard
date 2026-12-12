import { warmupImageLimit } from "./warmups";

// Keep a multi-image save inside the same request and revision as the message.
export async function prepareWarmupUploads(files: File[]) {
  if (files.reduce((size, file) => size + file.size, 0) <= warmupImageLimit) return files;
  const budget = Math.floor(warmupImageLimit / files.length);
  const uploads: File[] = [];
  for (const file of files) {
    if (file.size <= budget) { uploads.push(file); continue; }
    const source = new Image();
    const url = URL.createObjectURL(file);
    try {
      source.src = url;
      await source.decode();
      const canvas = document.createElement("canvas");
      let scale = Math.min(1, 2400 / Math.max(source.naturalWidth, source.naturalHeight));
      for (;;) {
        canvas.width = Math.max(1, Math.round(source.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(source.naturalHeight * scale));
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error();
        ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/webp", 0.9));
        if (!blob) throw new Error();
        if (blob.size <= budget) {
          uploads.push(new File([blob], file.name, { type: blob.type }));
          break;
        }
        scale *= 0.8;
      }
    } catch { throw new Error("이미지를 읽지 못했습니다. 파일을 다시 선택해 주세요."); }
    finally { URL.revokeObjectURL(url); }
  }
  return uploads;
}
