import { z } from "zod";
import { requireCourseDocumentMember } from "@/lib/course-documents/server";
import { instructorCourses } from "@/lib/instructors/server";

const schema = z.object({
  revision: z.number().int().nonnegative(),
  changes: z.object({
    name:z.string().trim().min(1).max(200), phone:z.string().trim().max(40).regex(/^[+\d\s()-]*$/u),
    email:z.union([z.email(),z.literal("")]), address:z.string().trim().max(500),
  }).partial().strict().refine(value=>Object.keys(value).length>0),
});
export async function PATCH(request: Request, {params}: {params: Promise<{courseId:string}>}) {
  const fail = (message:string,status:number) => Response.json({message},{status});
  try {
    if (request.headers.get("origin") && request.headers.get("origin") !== new URL(request.url).origin) return fail("요청 출처를 확인해 주세요.",403);
    const ctx = await requireCourseDocumentMember();
    const group = await instructorCourses(ctx,(await params).courseId);
    if (!group) return fail("강사를 찾을 수 없습니다.",404);
    const input = schema.safeParse(await request.json().catch(()=>null));
    if (!input.success) return fail("이름, 전화번호, 이메일 형식을 확인해 주세요.",400);
    const {revision,changes} = input.data;
    const values = {...changes, updated_by:ctx.user.id, revision:revision+1};
    const db = ctx.admin.from("instructor_directory_profiles");
    const write = revision ? db.update(values).eq("workspace_id",ctx.membership.workspace_id).eq("instructor_key",group.key).eq("revision",revision)
      : db.insert({...values,workspace_id:ctx.membership.workspace_id,instructor_key:group.key});
    const {data,error} = await write.select("revision").maybeSingle();
    if (error?.code==="23505" || (!error && !data)) return fail("다른 사용자가 먼저 수정했습니다. 새로고침 후 다시 시도해 주세요.",409);
    if (error) throw error;
    return Response.json({revision:data!.revision});
  } catch (error) {
    if (error instanceof Error && error.message==="UNAUTHORIZED") return fail("로그인이 필요합니다.",401);
    return fail("강사 정보를 저장하지 못했습니다.",500);
  }
}
