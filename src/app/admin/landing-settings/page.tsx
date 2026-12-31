import { policyAdmin } from "../landing-policies/access";
import { getLandingGtm } from "@/lib/admin/landing-settings";
import { TrackingForm } from "./tracking-form";

export default async function LandingSettings() {
  const admin = await policyAdmin();
  const id = await getLandingGtm(admin).catch(() => null);
  return <main className="mx-auto max-w-3xl space-y-6 px-5 py-8">
    <h1 className="text-2xl font-bold">국내매체 랜딩페이지 설정</h1>
    {id === null ? <p role="alert">설정을 불러오지 못했습니다. <a className="underline" href="/admin/landing-settings">다시 시도</a></p> :
      <TrackingForm initialId={id} />}
  </main>;
}
