import { z } from "zod";
import {
  assertInstructorContractOrigin,
  instructorContractResponseError,
  instructorContractShare,
  requireInstructorContractContext,
} from "@/lib/contracts/instructor-contract-template-server";

type Params = { params: Promise<{ contractId: string }> };
const shareInput = z.object({ enabled: z.boolean() });

async function shareResponse({ params }: Params, enabled?: boolean) {
  const contractId = z.uuid().parse((await params).contractId);
  const result = await instructorContractShare(await requireInstructorContractContext(), contractId, enabled);
  return Response.json(result, { headers: { "Cache-Control": "private, no-store" } });
}

export async function GET(_request: Request, params: Params) {
  try {
    return await shareResponse(params);
  } catch (error) {
    return instructorContractResponseError(error);
  }
}

export async function PATCH(request: Request, params: Params) {
  try {
    assertInstructorContractOrigin(request);
    const { enabled } = shareInput.parse(await request.json());
    return await shareResponse(params, enabled);
  } catch (error) {
    return instructorContractResponseError(error);
  }
}
