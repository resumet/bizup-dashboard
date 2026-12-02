import { postContractInquiry } from "@/lib/contracts/inquiries-server";
export async function POST(request: Request, { params }: { params: Promise<{ contractId: string }> }) {
  return postContractInquiry(request, await params);
}
