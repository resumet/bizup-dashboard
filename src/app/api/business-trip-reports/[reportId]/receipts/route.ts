import { z } from "zod";
import { assertBusinessTripReportOrigin, businessTripReportResponseError, BusinessTripReportError,
  loadBusinessTripReport, requireBusinessTripReportContext, tripReceiptBlob, uploadTripReceipt } from "@/lib/business-trip-reports/server";

type Context = { params: Promise<{ reportId: string }> };
export async function POST(request: Request, { params }: Context) {
  try {
    assertBusinessTripReportOrigin(request);
    const ctx = await requireBusinessTripReportContext();
    const id = z.uuid().parse((await params).reportId);
    const file = (await request.formData()).get("file");
    if (!(file instanceof File)) throw new BusinessTripReportError("영수증 이미지를 선택해 주세요.");
    return Response.json({ image: await uploadTripReceipt(ctx, id, file) }, { status: 201 });
  } catch (e) { return businessTripReportResponseError(e); }
}

export async function GET(request: Request, { params }: Context) {
  try {
    const ctx = await requireBusinessTripReportContext();
    const report = await loadBusinessTripReport(ctx, (await params).reportId);
    const { data, error } = await tripReceiptBlob(ctx, report, new URL(request.url).searchParams.get("image") ?? "");
    if (error || !data) throw new BusinessTripReportError("영수증 이미지를 불러오지 못했습니다.", 404);
    return new Response(data, { headers: { "Content-Type": "image/webp", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  } catch (e) { return businessTripReportResponseError(e); }
}
