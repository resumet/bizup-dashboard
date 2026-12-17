import assert from "node:assert/strict";
import test from "node:test";
import { AppearanceNoteDraft } from "./note-draft";
import { appearanceChannelLabel } from "./appearance-fees";
import { resolveBatchChannel } from "./batch-appearances";

test("저장 중 입력한 메모와 빈 메모를 최신 리비전으로 차례대로 저장한다", async () => {
  const first = Promise.withResolvers<number>();
  const writes: [string, number][] = [];
  const draft = new AppearanceNoteDraft("기존", 4, async (text, revision) => {
    writes.push([text, revision]);
    return writes.length === 1 ? first.promise : revision + 1;
  }, () => {}, () => {});
  draft.edit("수정", false);
  const saving = draft.flush();
  draft.edit("", false);
  await draft.flush();
  first.resolve(5);
  await saving;
  assert.deepEqual(writes, [["수정", 4], ["", 5]]);
  assert.equal(draft.saved, "");
  assert.equal(draft.revision, 6);
});

test("입력을 멈추면 자동 저장하고 충돌 시 초안을 보존한다", async () => {
  const failed = Promise.withResolvers<string | undefined>();
  let writes = 0;
  const draft = new AppearanceNoteDraft("", 1, async () => {
    writes++;
    throw new Error("다른 사용자가 수정했습니다.");
  }, () => {}, failed.resolve);
  draft.edit("ㅎ", true);
  await draft.flush();
  assert.equal(writes, 0);
  draft.edit("확인", false);
  assert.equal(await failed.promise, "다른 사용자가 수정했습니다.");
  assert.equal(draft.text, "확인");
  assert.equal(draft.saved, "");
  await draft.flush();
  assert.equal(writes, 1);
});

test("초월스토리의 표시 이름으로 신청해도 원래 채널을 사용한다", () => {
  const label = appearanceChannelLabel("초월스토리 - 돈버는 사장님들");
  assert.equal(label, "초월스토리(두부)");
  assert.equal(resolveBatchChannel(label, []).name, "초월스토리");
  assert.equal(appearanceChannelLabel("두부"), "두부");
});
