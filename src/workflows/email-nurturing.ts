import { sleep } from "workflow";
import { capacity, dispatch, enqueue } from "@/lib/email-nurturing/worker";
import { claimRosters, refreshRoster } from "@/lib/email-nurturing/roster";
async function claim() {
  "use step";
  return claimRosters();
}
async function refresh(item: Parameters<typeof refreshRoster>[0]) {
  "use step";
  await refreshRoster(item);
}
async function prepare() {
  "use step";
  await enqueue();
  return capacity();
}
async function batch(size: number) {
  "use step";
  return dispatch(size);
}
export async function emailNurturing(sync = false) {
  "use workflow";
  if (sync) {
    const claims = await claim();
    for (let i = 0; i < claims.length; i += 4)
      await Promise.allSettled(
        claims.slice(i, i + 4).map((item) => refresh(item)),
      );
  }
  const { batch: max, remaining } = await prepare();
  if (!max) return;
  let budget = remaining;
  for (let i = 0; i < 45 && budget > 0; i++) {
    const claimed = await batch(Math.min(max, budget));
    if (!claimed) break;
    budget -= claimed;
    await sleep("1s");
  }
}
