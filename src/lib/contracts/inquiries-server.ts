import "server-only";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { contractRangeText, type ContractInquiry } from "./inquiries";
import { assertInstructorContractOrigin, InstructorContractError, instructorContractResponseError, loadPublicInstructorContract, requireInstructorContractContext } from "./instructor-contract-template-server";

type Scope = { code: string } | { contractId: string; workspaceId: string };
export async function listContractInquiries(scope: Scope) {
  const db = createAdminClient();
  const rows: ContractInquiry[] = [];
  for (let offset = 0; ; offset += 250) {
    let query = db.from("instructor_contract_inquiries").select("id,parent_id,author_role,message,quote,quote_start,created_at,instructor_contracts!inner()");
    query = "code" in scope ? query.eq("instructor_contracts.public_code", scope.code).eq("instructor_contracts.public_enabled", true)
      : query.eq("contract_id", scope.contractId).eq("instructor_contracts.workspace_id", scope.workspaceId);
    const { data, error } = await query.order("created_at").order("id").range(offset, offset + 249);
    if (error) throw new Error(`문의 조회 실패 ${error.code}`);
    rows.push(...data as ContractInquiry[]);
    if (data.length < 250) return rows;
  }
}
const common = z.object({ id: z.uuid(), message: z.string().trim().min(1).max(3000) });
const inputSchema = z.union([
  common.extend({ parentId: z.uuid() }).strict(),
  common.extend({ quote: z.string().min(1).max(2000), start: z.number().int().min(0).max(2147483647) }).strict(),
]);
export async function postContractInquiry(request: Request, key: { code: string } | { contractId: string }) {
  try {
    assertInstructorContractOrigin(request);
    const input = inputSchema.parse(await request.json());
    let scope: Scope;
    if ("code" in key) {
      if (!/^[A-Za-z0-9_-]{22}$/.test(key.code)) throw new InstructorContractError("공개 계약서를 찾을 수 없습니다.", 404);
      scope = key;
      if ("quote" in input) {
        const contract = await loadPublicInstructorContract(key.code);
        if (!contract) throw new InstructorContractError("공개 계약서를 찾을 수 없습니다.", 404);
        if (!input.quote.trim() || contractRangeText(contract.content).slice(input.start, input.start + input.quote.length) !== input.quote)
          throw new InstructorContractError("계약서 본문에서 문의할 문구를 다시 선택해 주세요.");
      }
    } else {
      const ctx = await requireInstructorContractContext();
      if (!ctx.isAdmin) throw new InstructorContractError("관리자만 답변할 수 있습니다.", 403);
      if (!("parentId" in input)) throw new InstructorContractError("답변할 문의를 선택해 주세요.");
      scope = { contractId: z.uuid().parse(key.contractId), workspaceId: ctx.workspaceId };
    }
    const { error } = await createAdminClient().rpc("append_contract_inquiry", {
      p_id: input.id, p_code: "code" in scope ? scope.code : null, p_workspace: "workspaceId" in scope ? scope.workspaceId : null,
      p_contract: "contractId" in scope ? scope.contractId : null, p_parent: "parentId" in input ? input.parentId : null,
      p_quote: "quote" in input ? input.quote : null, p_start: "start" in input ? input.start : null, p_message: input.message,
    });
    if (error?.code === "P0002") throw new InstructorContractError("계약서 또는 문의를 찾을 수 없습니다.", 404);
    if (error?.code === "P0001") throw new InstructorContractError("잠시 후 다시 등록해 주세요.", 429);
    if (error?.code === "23505") throw new InstructorContractError("이미 처리된 요청입니다. 문의 내역을 확인해 주세요.", 409);
    if (error) throw new Error(`문의 저장 실패 ${error.code}`);
    return Response.json({ id: input.id }, { status: 201 });
  } catch (error) { return instructorContractResponseError(error); }
}
