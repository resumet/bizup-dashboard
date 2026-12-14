import assert from "node:assert/strict";
import test from "node:test";

import {
  buildYoutubeRsCostDetails,
  parseYoutubeRsCostDetails,
  youtubeRsMatchScore,
  youtubeRsFee,
  youtubeRsTotals,
} from "./youtube-rs";
import { parseCourseCostInput } from "./calculation";

test("RS 이름은 공백·기호·조사 차이를 허용해 채널별로 한 번만 매칭한다", () => {
  assert.ok(youtubeRsMatchScore("꿈꾸는 사람들이", "꿈꾸는사람들") > 0);
  assert.ok(youtubeRsMatchScore("초월 스토리", "초월스토리") > 0);
  assert.equal(youtubeRsMatchScore("초월스토리", "다른 채널"), 0);

  const details = buildYoutubeRsCostDetails(
    [
      { id: "appearance-a", channelName: "초월스토리", channelUrl: "https://youtube.test/a" },
      { id: "appearance-b", channelName: "꿈꾸는사람들", channelUrl: "https://youtube.test/b" },
    ],
    [
      { channelId: "a", channelName: "초월스토리", channelUrl: "https://youtube.test/a", rsPercent: 20 },
      { channelId: "b", channelName: "꿈꾸는 사람들", channelUrl: "https://youtube.test/b", rsPercent: 30 },
    ],
    [
      { id: "order-a", name: "김가람", rsLabel: "초월 스토리", currentAmount: 100_000, status: "결제완료" },
      { id: "order-b", name: "이누리", rsLabel: "꿈꾸는 사람들이", currentAmount: 200_000, status: " 결제완료 " },
      { id: "order-c", name: "환불", rsLabel: "초월스토리", currentAmount: 0, status: "전액환불" },
    ],
    "2026-10-29T00:00:00.000Z",
  );

  assert.deepEqual(details.channels.map((channel) => ({
    name: channel.channelName,
    percent: channel.rsPercent,
    payers: channel.payers.map((payer) => payer.name),
  })), [
    { name: "초월스토리", percent: 20, payers: ["김가람"] },
    { name: "꿈꾸는사람들", percent: 30, payers: ["이누리"] },
  ]);
  assert.deepEqual(youtubeRsTotals(details), { payerCount: 2, paymentAmount: 300_000, feeAmount: 74_000 });
});

test("저장할 상세 내역은 서버에서 수수료를 다시 계산한다", () => {
  const parsed = parseYoutubeRsCostDetails({
    kind: "YOUTUBE_RS",
    version: 1,
    calculatedAt: "2026-10-29T00:00:00.000Z",
    channels: [{
      appearanceId: "appearance-a",
      channelName: "초월스토리",
      channelUrl: "",
      rsPercent: 25,
      payers: [{ orderId: "order-a", name: "김가람", rsLabel: "초월스토리", paymentAmount: 100_000, feeAmount: 1, included: true }],
    }],
  });
  assert.equal(parsed?.channels[0].payers[0].feeAmount, 23_125);

  const input = parseCourseCostInput({
    name: "변조한 이름",
    managerName: "변조한 담당자",
    grossAmount: 1,
    burdenType: "SHARED",
    companyShareRate: 50,
    status: "PLANNED",
    calculationDetails: parsed,
  });
  assert.deepEqual({ name: input.name, manager: input.managerName, amount: input.grossAmount, status: input.status }, {
    name: "유튜브 RS · 초월스토리",
    manager: "유튜브",
    amount: 23_125,
    status: "PAID",
  });
  assert.match(input.paidDate, /^\d{4}-\d{2}-\d{2}$/u);
  assert.ok(parsed);
  const grouped = { ...parsed, channels: [...parsed.channels, { ...parsed.channels[0], appearanceId: "second", channelName: "다른 채널" }] };
  assert.throws(() => parseCourseCostInput({ ...input, calculationDetails: grouped }, "create"), /채널별/);
  assert.equal(parseCourseCostInput({ ...input, calculationDetails: grouped }, "update").grossAmount, 46250);
  assert.equal(parseCourseCostInput(input, "create").grossAmount, 23125);
});

test("부분환불 주문은 남은 결제금액 기준으로 RS를 계산하고 전액환불은 제외한다", () => {
  assert.equal(youtubeRsFee(70_000, 20), 12_950);
  const details = buildYoutubeRsCostDetails(
    [{ id: "appearance-a", channelName: "초월스토리", channelUrl: "" }],
    [{ channelId: "a", channelName: "초월스토리", channelUrl: "", rsPercent: 20 }],
    [
      { id: "partial", name: "부분환불자", rsLabel: "초월스토리", currentAmount: 70_000, status: "부분환불" },
      { id: "full", name: "전액환불자", rsLabel: "초월스토리", currentAmount: 0, status: "전액환불" },
    ],
  );
  assert.deepEqual(details.channels[0].payers.map((payer) => [payer.name, payer.paymentAmount, payer.feeAmount]), [["부분환불자", 70_000, 12_950]]);
});
