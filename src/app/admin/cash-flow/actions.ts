"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { getAuthenticatedUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireCourseOperationsMembership } from "@/lib/course-operations/server";
import { hasAdminAccess } from "@/lib/admin/access";
import { toKoreaDate } from "@/lib/course-operations/schedule";
import { MAX_AMOUNT } from "@/lib/cash-ledger/model";
import { frequencies } from "@/lib/cash-ledger/daily-flow";

const value = z.number().int().min(-MAX_AMOUNT).max(MAX_AMOUNT);
const party = z.string().trim().min(1).max(120);
const uuid = z.string().uuid();
const schema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("saveRecurring"),
    name: party,
    amount: value.positive(),
    frequency: z.enum(frequencies),
    start: z.iso.date(),
    end: z.iso.date().nullable(),
    existing: z
      .object({ id: uuid, revision: z.number().int().positive() })
      .optional(),
  }),
  z.object({
    kind: z.literal("removeRecurring"),
    id: uuid,
    revision: z.number().int().positive(),
  }),
  z.object({
    kind: z.literal("cardStart"),
    date: z.iso.date(),
    existing: z
      .object({ id: uuid, revision: z.number().int().positive() })
      .optional(),
  }),
  z.object({
    kind: z.literal("ownerAdvance"),
    date: z.iso.date(),
    amount: value.positive(),
    existing: z
      .object({ id: uuid, revision: z.number().int().positive() })
      .optional(),
  }),
  z.object({
    kind: z.literal("removeAdvance"),
    id: uuid,
    revision: z.number().int().positive(),
  }),
  z.object({
    kind: z.literal("saveItem"),
    category: z.literal("expense"),
    date: z.iso.date(),
    courseId: z.null(),
    name: z.string().trim().max(120),
    amount: value.positive(),
    existing: z
      .object({ id: uuid, revision: z.number().int().positive() })
      .optional(),
  }),
  z.object({
    kind: z.literal("removeItem"),
    id: uuid,
    revision: z.number().int().positive(),
  }),
  z.object({
    kind: z.literal("removeLoan"),
    id: uuid,
    revision: z.number().int().positive(),
    records: z.record(uuid, z.boolean()),
  }),
  z.object({
    kind: z.literal("editLoan"),
    name: party,
    id: uuid,
    revision: z.number().int().positive(),
    party,
    amount: value.positive(),
    date: z.iso.date(),
  }),
  z.object({ kind: z.literal("balance"), amount: value }),
  z.object({
    kind: z.literal("loan"),
    name: party,
    party,
    amount: value.positive(),
    date: z.iso.date(),
  }),
  z.object({
    kind: z.literal("repayment"),
    party,
    amount: value.positive(),
    date: z.iso.date().refine((d) => d.endsWith("-15")),
    loan: uuid,
  }),
  z.object({ kind: z.literal("complete"), id: uuid }),
  z.object({ kind: z.literal("cancel"), id: uuid }),
]);
export async function saveCashEvent(input: z.infer<typeof schema>) {
  const user = await getAuthenticatedUser(await createClient());
  if (!user) return "로그인이 필요합니다.";
  const membership = await requireCourseOperationsMembership(user.id);
  if (!hasAdminAccess(user.email, membership.role))
    return "관리자만 변경할 수 있습니다.";
  const result = schema.safeParse(input);
  if (!result.success) return "날짜, 상대방과 금액을 확인해 주세요.";
  const item = result.data;
  const ws = membership.workspace_id;
  const db = createAdminClient().from("cash_flow_events");
  const today = toKoreaDate(new Date().toISOString());
  if (item.kind === "saveRecurring" || item.kind === "removeRecurring") {
    const table = createAdminClient().from("cash_flow_recurring_expenses");
    if (item.kind === "removeRecurring") {
      const { data, error } = await table
        .delete()
        .eq("workspace_id", ws)
        .eq("id", item.id)
        .eq("revision", item.revision)
        .select("id")
        .maybeSingle();
      if (error || !data)
        return "정기 지출을 삭제하지 못했습니다. 새로고침 후 확인해 주세요.";
    } else {
      if (item.end && item.end < item.start)
        return "종료일은 시작일보다 빠를 수 없습니다.";
      const fields = {
        item_name: item.name,
        amount: item.amount,
        frequency: item.frequency,
        start_date: item.start,
        end_date: item.end,
      };
      const query = item.existing
        ? table
            .update({
              ...fields,
              revision: item.existing.revision + 1,
              updated_by: user.id,
              updated_at: new Date().toISOString(),
            })
            .eq("workspace_id", ws)
            .eq("id", item.existing.id)
            .eq("revision", item.existing.revision)
        : table.insert({ ...fields, workspace_id: ws, created_by: user.id });
      const { data, error } = await query.select("id").maybeSingle();
      if (error || !data)
        return "정기 지출을 저장하지 못했습니다. 새로고침 후 확인해 주세요.";
    }
    revalidatePath("/admin/cash-flow");
    return null;
  }
  if (
    item.kind === "cardStart" ||
    item.kind === "ownerAdvance" ||
    item.kind === "removeAdvance"
  ) {
    const table = createAdminClient().from("cash_flow_ad_cards");
    if (item.kind === "removeAdvance") {
      const { data, error } = await table
        .delete()
        .eq("workspace_id", ws)
        .eq("kind", "advance")
        .eq("id", item.id)
        .eq("revision", item.revision)
        .select("id")
        .maybeSingle();
      if (error || !data)
        return "입금 기록이 변경되었습니다. 새로고침 후 확인해 주세요.";
    } else {
      const kind = item.kind === "cardStart" ? "start" : "advance";
      const fields = {
        event_date: item.date,
        amount: item.kind === "ownerAdvance" ? item.amount : 0,
      };
      const query = item.existing
        ? table
            .update({ ...fields, edited_by: user.id })
            .eq("workspace_id", ws)
            .eq("kind", kind)
            .eq("id", item.existing.id)
            .eq("revision", item.existing.revision)
        : table.insert({
            ...fields,
            workspace_id: ws,
            kind,
            created_by: user.id,
          });
      const { data, error } = await query.select("id").maybeSingle();
      if (error?.message === "missing card start")
        return "카드 결제 시작일을 먼저 저장해 주세요.";
      if (error || !data)
        return "카드 설정 또는 입금 기록을 저장하지 못했습니다. 새로고침 후 확인해 주세요.";
    }
  } else if (item.kind === "saveItem" || item.kind === "removeItem") {
    const admin = createAdminClient();
    const items = admin.from("cash_flow_items");
    if (item.kind === "removeItem") {
      const { data, error } = await items
        .delete()
        .eq("kind", "expense")
        .eq("workspace_id", ws)
        .eq("id", item.id)
        .eq("revision", item.revision)
        .select("id")
        .maybeSingle();
      if (error || !data)
        return "내역이 변경되었거나 삭제할 수 없습니다. 새로고침 후 확인해 주세요.";
    } else {
      if (!item.name) return "예상 지출 항목명을 입력해 주세요.";
      const fields = { amount: item.amount, item_name: item.name };
      if (item.existing) {
        const q = items
          .update({
            ...fields,
            revision: item.existing.revision + 1,
            edited_by: user.id,
            updated_at: new Date().toISOString(),
          })
          .eq("workspace_id", ws)
          .eq("id", item.existing.id)
          .eq("revision", item.existing.revision)
          .eq("event_date", item.date)
          .eq("kind", item.category);

        const { data, error } = await q.select("id").maybeSingle();
        if (error || !data)
          return "내역이 변경되었거나 수정할 수 없습니다. 새로고침 후 확인해 주세요.";
      } else {
        const { error } = await items.insert({
          ...fields,
          workspace_id: ws,
          course_id: item.courseId,
          event_date: item.date,
          kind: item.category,
          created_by: user.id,
        });
        if (error) return "지출 내역을 저장하지 못했습니다.";
      }
    }
  } else if (item.kind === "removeLoan") {
    const { data, error } = await createAdminClient().rpc(
      "remove_cash_flow_loan",
      {
        p_workspace: ws,
        p_id: item.id,
        p_revision: item.revision,
        p_records: item.records,
      },
    );
    if (error)
      return "차입금을 삭제하지 못했습니다. 잠시 후 다시 시도해 주세요.";
    if (!data)
      return "차입금 또는 상환 내역이 변경되었습니다. 새로고침 후 확인해 주세요.";
  } else if (item.kind === "editLoan") {
    if (item.date > today) return "차입일은 오늘까지 입력할 수 있습니다.";
    const { data, error } = await db
      .update({
        party: item.party,
        item_name: item.name,
        amount: item.amount,
        event_date: item.date,
        edited_by: user.id,
      })
      .eq("workspace_id", ws)
      .eq("kind", "loan")
      .eq("id", item.id)
      .eq("revision", item.revision)
      .select("id")
      .maybeSingle();
    if (error?.message === "loan below repayments")
      return "차입액은 상환 완료액과 예정액의 합계 이상이어야 합니다.";
    if (error?.message === "loan after repayment")
      return "차입일은 첫 상환일보다 늦을 수 없습니다.";
    if (error)
      return "차입금을 수정하지 못했습니다. 잠시 후 다시 시도해 주세요.";
    if (!data)
      return "다른 관리자가 변경한 내역이 있습니다. 새로고침 후 다시 확인해 주세요.";
  } else if (item.kind === "complete" || item.kind === "cancel") {
    const query =
      item.kind === "complete"
        ? db.update({ paid: true, paid_by: user.id }).lte("event_date", today)
        : db.delete();
    const { data, error } = await query
      .eq("workspace_id", ws)
      .eq("kind", "repayment")
      .eq("id", item.id)
      .eq("paid", false)
      .select("id")
      .maybeSingle();
    if (error || !data)
      return "상환일 또는 처리 상태가 변경되었습니다. 새로고침 후 확인해 주세요.";
  } else {
    if (item.kind === "loan" && item.date > today)
      return "차입일은 오늘까지 입력할 수 있습니다.";
    const { error } = await db.insert({
      workspace_id: ws,
      created_by: user.id,
      kind: item.kind,
      amount: item.amount,
      event_date: item.kind === "balance" ? today : item.date,
      party: item.kind === "balance" ? "" : item.party,
      item_name: item.kind === "loan" ? item.name : "",
      loan_id: item.kind === "repayment" ? item.loan : null,
    });
    if (error)
      return item.kind === "repayment"
        ? "차입일과 상환 계획을 제외한 잔여 원금을 확인해 주세요."
        : "저장하지 못했습니다. 잠시 후 다시 시도해 주세요.";
  }
  revalidatePath("/admin/cash-flow");
  return null;
}
