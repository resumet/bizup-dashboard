import { businessTripReportVersionSchema } from "@/lib/business-trip-reports/model";
import {
  assertBusinessTripReportOrigin,
  businessTripReportResponseError,
  completeBusinessTripPayment,
  requireBusinessTripReportContext,
} from "@/lib/business-trip-reports/server";

export async function POST(request: Request, context: RouteContext<"/api/business-trip-reports/[reportId]/complete-payment">) {
  try {
    assertBusinessTripReportOrigin(request);
    const { reportId } = await context.params;
    const { version } = businessTripReportVersionSchema.parse(await request.json());
    await completeBusinessTripPayment(await requireBusinessTripReportContext(), reportId, version);
    return Response.json({ ok: true });
  } catch (error) {
    return businessTripReportResponseError(error);
  }
}
