/** Replace clipboard image sources while preserving captions, links and surrounding formatted text. */
export function stageGuideClipboardHtml(html: string, transfer: DataTransfer, stage: (file: File) => string) {
  if (!/<img\b/iu.test(html)) return null;
  const files = Array.from(transfer.files).filter(file => file.type.startsWith("image/"));
  if (!files.length) {
    for (const item of Array.from(transfer.items)) {
      const file = item.kind === "file" && item.type.startsWith("image/") && item.getAsFile();
      if (file) files.push(file);
    }
  }
  if (!files.length && !/data:image\//iu.test(html)) return null;
  const doc = new DOMParser().parseFromString(html, "text/html");
  const images = Array.from(doc.body.querySelectorAll("img"));
  let changed = false;
  images.forEach((image, index) => {
    let file = files.length === images.length ? files[index] : undefined;
    if (!file) {
      const data = /^data:(image\/(?:png|jpeg|webp));base64,([\s\S]+)$/iu.exec(image.getAttribute("src") ?? "");
      if (!data) return;
      const base64 = data[2].replace(/\s/gu, "");
      if (base64.length > 4 * Math.ceil(10 * 1024 * 1024 / 3)) throw new Error("이미지는 10MB까지 업로드할 수 있습니다.");
      const bytes = Uint8Array.from(atob(base64), char => char.charCodeAt(0));
      file = new File([bytes], "clipboard-image", { type: data[1].toLowerCase() });
    }
    image.setAttribute("src", stage(file));
    image.removeAttribute("srcset");
    changed = true;
  });
  return changed ? doc.body.innerHTML : null;
}
