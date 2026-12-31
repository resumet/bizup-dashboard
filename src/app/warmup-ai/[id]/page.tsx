import { WarmupDraft } from "./warmup-draft";
export const metadata = {
  title: "7일 챌린지 초안",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <WarmupDraft key={id} id={id} />;
}
