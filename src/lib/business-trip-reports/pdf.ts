import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, PageSizes, rgb } from "pdf-lib";
import { overviewRows, receiptCaption, tripByline, tripFooter, tripReportTitle, type TripDocument } from "./document";

export async function buildTripPdf(
  doc: TripDocument,
  cost: number,
  fontBytes: Uint8Array,
  receiptJpeg: (image: string) => Promise<Uint8Array>,
) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(tripReportTitle);
  pdf.setAuthor(doc.name);
  pdf.registerFontkit(fontkit);
  const font = await pdf.embedFont(fontBytes);
  const margin = 44;
  let page = pdf.addPage(PageSizes.A4);
  const width = page.getWidth() - margin * 2;
  let y = page.getHeight() - margin;
  function space(height: number) {
    if (y - height < margin) {
      page = pdf.addPage(PageSizes.A4);
      y = page.getHeight() - margin;
    }
  }
  function text(value: string, size: number) {
    const height = size * 1.6;
    function line(s: string) {
      space(height);
      page.drawText(s, {
        x: margin,
        y: y - size,
        size,
        font,
        color: rgb(0.09, 0.13, 0.2),
      });
      y -= height;
    }
    for (const paragraph of value.split(/\r?\n/)) {
      let buffer = "",
        used = 0;
      for (const c of paragraph) {
        const w = font.widthOfTextAtSize(c, size);
        if (used + w > width && buffer) {
          line(buffer);
          buffer = "";
          used = 0;
        }
        buffer += c;
        used += w;
      }
      line(buffer);
    }
  }
  text(tripReportTitle, 23);
  text(tripByline(doc.name, doc.writtenOn, doc.receipts.length, cost), 10);
  y -= 12;
  text("1. 출장개요", 15);
  y -= 5;
  for (const [label, value] of overviewRows(doc, cost))
    text(`${label}    ${value}`, 11);
  y -= 15;
  space(100);
  text("2. 경비 영수증", 15);
  if (!doc.receipts.length) text("첨부된 영수증이 없습니다.", 11);
  for (const [i, receipt] of doc.receipts.entries()) {
    const heading = receiptCaption(receipt, i);
    if (!receipt.image) {
      text(heading, 12);
      continue;
    }
    const image = await pdf.embedJpg(await receiptJpeg(receipt.image));
    const headingSpace = 24 + Math.ceil(font.widthOfTextAtSize(heading, 12) / width) * 20;
    const available = y - margin - headingSpace;
    const imageHeight = available >= 320 ? Math.min(580, available) : 580;
    const scale = Math.min(width / image.width, imageHeight / image.height, 1);
    const h = image.height * scale,
      w = image.width * scale;
    space(headingSpace + h);
    text(heading, 12);
    y -= 5;
    page.drawImage(image, { x: margin, y: y - h, width: w, height: h });
    y -= h + 15;
  }
  y -= 12;
  text(tripFooter, 10);
  return pdf.save();
}
