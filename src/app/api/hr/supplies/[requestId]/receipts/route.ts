import { z } from "zod";
import { attachmentType } from "@/lib/cash-ledger/model";
import { isSameOriginRequest } from "@/lib/course-intake/auth";
import { loadSupplyRequest, requireSupplyRequestContext, SupplyRequestServerError } from "@/lib/supply-requests/server";

type Context = { params: Promise<{ requestId: string }> };
const privateHeaders = { "Cache-Control": "private, no-store" };

async function authorize(params: Context["params"]) {
  const { requestId } = await params;
  const context = await requireSupplyRequestContext();
  if (!z.uuid().safeParse(requestId).success) throw new SupplyRequestServerError("비품 신청을 찾을 수 없습니다.", 404);
  await loadSupplyRequest(context, requestId);
  return { table: context.admin.from("supply_request_receipts"), requestId };
}

function failure(error: unknown) {
  if (error instanceof SupplyRequestServerError) return Response.json({ message: error.message }, { status: error.status, headers: privateHeaders });
  const message = error instanceof Error ? error.message : "";
  if (message === "UNAUTHORIZED") return Response.json({ message: "로그인이 필요합니다." }, { status: 401 });
  if (message === "PERSONNEL_INACTIVE") return Response.json({ message: "영수증에 접근할 권한이 없습니다." }, { status: 403 });
  return Response.json({ message: "영수증을 처리하지 못했습니다. 다시 시도해 주세요." }, { status: 500 });
}

export async function GET(request: Request, { params }: Context) {
  try {
    const { table, requestId } = await authorize(params);
    const query = new URL(request.url).searchParams;
    const id = query.get("file");
    if (id === null) {
      const { data, error } = await table.select("id,name,mime_type").eq("request_id", requestId).order("created_at").order("id");
      if (error) throw error;
      return Response.json(data, { headers: privateHeaders });
    }
    if (!z.uuid().safeParse(id).success) throw new SupplyRequestServerError("영수증을 찾을 수 없습니다.", 404);
    const { data, error } = await table.select("name,mime_type,content").eq("request_id", requestId).eq("id", id).maybeSingle();
    if (error) throw error;
    if (!data) throw new SupplyRequestServerError("영수증을 찾을 수 없습니다.", 404);
    const bytes = Buffer.from(data.content.slice(2), "hex");
    const inlineImage = query.get("preview") === "1" && data.mime_type.startsWith("image/") && receiptMime(bytes) === data.mime_type;
    return new Response(bytes, { headers: { ...privateHeaders, "Content-Type": data.mime_type,
      "Content-Disposition": `${inlineImage ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(data.name).replace(/'/g, "%27")}`,
      "X-Content-Type-Options": "nosniff" } });
  } catch (error) { return failure(error); }
}

function receiptMime(bytes: Buffer) {
  if (bytes.subarray(0, 5).toString() === "%PDF-") return "application/pdf";
  if (bytes.subarray(0, 3).toString("hex") === "ffd8ff") return "image/jpeg";
  if (bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a") return "image/png";
  if (bytes.subarray(0, 4).toString() === "RIFF" && bytes.subarray(8, 12).toString() === "WEBP") return "image/webp";
  if (["GIF87a", "GIF89a"].includes(bytes.subarray(0, 6).toString())) return "image/gif";
  return null;
}

export async function POST(request: Request, { params }: Context) {
  try {
    if (!isSameOriginRequest(request)) throw new SupplyRequestServerError("요청 출처를 확인해 주세요.", 403);
    const { table, requestId } = await authorize(params);
    const file = (await request.formData()).get("file");
    if (!(file instanceof File)) throw new SupplyRequestServerError("첨부할 영수증을 선택해 주세요.", 400);
    let format;
    try { format = attachmentType(file); }
    catch { throw new SupplyRequestServerError("4MB 이하의 PDF 또는 이미지 파일을 선택해 주세요.", 400); }
    const bytes = Buffer.from(await file.arrayBuffer());
    if (receiptMime(bytes) !== format.mime) throw new SupplyRequestServerError("PDF 또는 이미지 파일 형식을 확인해 주세요.", 400);
    const { data, error } = await table.insert({ request_id: requestId, name: file.name, mime_type: format.mime,
      content: "\\x" + bytes.toString("hex") }).select("id,name,mime_type").single();
    if (error?.code === "23505") throw new SupplyRequestServerError("이미 첨부된 영수증입니다.", 409);
    if (error) throw error;
    return Response.json(data, { status: 201, headers: privateHeaders });
  } catch (error) { return failure(error); }
}
