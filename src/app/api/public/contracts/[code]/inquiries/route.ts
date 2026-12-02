import { postContractInquiry } from "@/lib/contracts/inquiries-server";
export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  return postContractInquiry(request, await params);
}
