import { sleep } from "workflow";
import { capacity, dispatch, enqueue } from "@/lib/email-nurturing/worker";
async function prepare() {
  "use step";
  await enqueue();
  return capacity();
}
async function batch(size: number) {
  "use step";
  return dispatch(size);
}
export async function emailNurturing() {
  "use workflow";
  const max = await prepare();
  if (!max) return;
  for (let i = 0; i < 45; i++) {
    if (!(await batch(max))) break;
    await sleep("1s");
  }
}
