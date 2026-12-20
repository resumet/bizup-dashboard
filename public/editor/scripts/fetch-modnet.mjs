// 사진 배경 지우기(MODNet) 모델 파일을 만드는 스크립트
// 편집기는 models/Xenova/modnet/onnx/model-0.json, model-1.json 두 파일을 받아
// 각 파일의 {"base64": "..."} 값을 이어 붙여 ONNX 모델로 씁니다 (assets/cutout-*.js 참고).
//
// 사용법 (편집기 폴더 루트에서, Node 18+):
//   node scripts/fetch-modnet.mjs
// 결과: models/Xenova/modnet/onnx/model-0.json, model-1.json
//
// 원본: https://huggingface.co/Xenova/modnet (fp32 ONNX, 약 25.9MB)
// claude.ai에 올라가 있던 원본 파일의 크기는 model-0.json 17,333,350 B, model-1.json 17,184,866 B 입니다.
// 나누는 위치는 달라도 됩니다. 편집기는 두 조각을 순서대로 이어 붙이기만 합니다.

import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "models/Xenova/modnet/onnx");
const URL_ = "https://huggingface.co/Xenova/modnet/resolve/main/onnx/model.onnx";

const res = await fetch(URL_);
if (!res.ok) throw new Error(`모델을 받지 못했습니다: ${res.status} ${URL_}`);
const bytes = new Uint8Array(await res.arrayBuffer());
if (bytes.length < 20_000_000) throw new Error(`모델 크기가 예상보다 작습니다 (${bytes.length} B). fp32 model.onnx 인지 확인하세요.`);

const b64 = Buffer.from(bytes).toString("base64");
// base64를 4글자 경계에서 반으로 나눠야 각 조각을 따로 디코딩해도 깨지지 않습니다.
const half = Math.floor(b64.length / 2 / 4) * 4;
const parts = [b64.slice(0, half), b64.slice(half)];

await mkdir(OUT, { recursive: true });
for (const [i, p] of parts.entries()) {
  await writeFile(join(OUT, `model-${i}.json`), JSON.stringify({ base64: p }));
}
console.log(`완료: ${bytes.length} B 모델을 2개 파일로 저장했습니다 → ${OUT}`);
