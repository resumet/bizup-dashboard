import { useEffect, useRef, useState } from "react";
import { toast } from "@/components/ui/toast";
import { type Photos, validate } from "./media";
import { ownedPath, remoteImage, replaceOwned } from "./adapters";

const tools = [
  "사각형",
  "화살표",
  "사각 모자이크",
  "원형 모자이크",
  "선택",
] as const;
type Shape = {
  tool: (typeof tools)[number];
  x: number;
  y: number;
  u: number;
  v: number;
};
function paint(
  canvas: HTMLCanvasElement,
  original: ImageBitmap,
  shapes: Shape[],
  selected = -1,
) {
  const c = canvas.getContext("2d")!;
  canvas.width = original.width;
  canvas.height = original.height;
  c.drawImage(original, 0, 0);
  const unit = Math.max(2, canvas.width / 300);
  c.lineWidth = unit;
  c.strokeStyle = "#ef2323";
  c.fillStyle = c.strokeStyle;
  for (const { tool, x, y, u, v } of shapes) {
    const w = u - x,
      h = v - y;
    if (tool === "사각형") c.strokeRect(x, y, w, h);
    else if (tool === "화살표") {
      const angle = Math.atan2(h, w);
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(u, v);
      c.stroke();
      c.beginPath();
      c.moveTo(u, v);
      for (const d of [-0.47, 0.47])
        c.lineTo(
          u - unit * 5 * Math.cos(angle + d),
          v - unit * 5 * Math.sin(angle + d),
        );
      c.fill();
    } else if (w && h) {
      const tmp = document.createElement("canvas");
      tmp.width = Math.max(1, Math.round(Math.abs(w) / (unit * 4)));
      tmp.height = Math.max(1, Math.round(Math.abs(h) / (unit * 4)));
      tmp
        .getContext("2d")!
        .drawImage(
          canvas,
          Math.min(x, u),
          Math.min(y, v),
          Math.abs(w),
          Math.abs(h),
          0,
          0,
          tmp.width,
          tmp.height,
        );
      c.save();
      if (tool === "원형 모자이크") {
        c.beginPath();
        c.ellipse(
          (x + u) / 2,
          (y + v) / 2,
          Math.abs(w) / 2,
          Math.abs(h) / 2,
          0,
          0,
          Math.PI * 2,
        );
        c.clip();
      }
      c.imageSmoothingEnabled = false;
      c.drawImage(
        tmp,
        Math.min(x, u),
        Math.min(y, v),
        Math.abs(w),
        Math.abs(h),
      );
      c.restore();
    }
  }
  if (shapes[selected]) {
    const { x, y, u, v } = shapes[selected];
    c.strokeStyle = c.fillStyle = "#2074ea";
    c.setLineDash([unit * 2, unit]);
    c.strokeRect(x, y, u - x, v - y);
    c.fillRect(u - unit * 2, v - unit * 2, 4 * unit, 4 * unit);
  }
}
type Props = {
  src: string;
  guideId?: string;
  photos: Photos;
  close: () => void;
  apply: (src: string) => void;
};
export default function Photo({ src, guideId, photos, close, apply }: Props) {
  const dialog = useRef<HTMLDialogElement>(null),
    canvas = useRef<HTMLCanvasElement>(null);
  const [bitmap, setBitmap] = useState<ImageBitmap>(),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [tool, setTool] = useState<Shape["tool"]>("사각형");
  const [items, setItems] = useState<Shape[]>([]),
    [selected, select] = useState(-1);
  const [history, setHistory] = useState<Shape[][]>([]);
  const drag = useRef<{
    x: number;
    y: number;
    shape: Shape;
    index: number;
    move: boolean;
  } | null>(null);
  const owned = ownedPath(src, guideId);
  useEffect(() => {
    const d = dialog.current!;
    d.showModal();
    const ctl = new AbortController();
    let original: ImageBitmap | undefined;
    async function load() {
      const asset = photos.assets.get(src);
      await asset?.pending;
      const file =
        asset?.file ??
        (owned
          ? await (await fetch(src, { signal: ctl.signal })).blob()
          : await remoteImage(src, ctl.signal));
      original = await createImageBitmap(file);
      if (ctl.signal.aborted) original.close();
      else setBitmap(original);
    }
    load().catch(() => {
      if (!ctl.signal.aborted)
        setError("원본 사진을 읽을 수 없습니다. 파일을 다시 첨부해 주세요.");
    });
    return () => {
      ctl.abort();
      original?.close();
      d.close();
    };
  }, [src, photos, owned]);
  useEffect(() => {
    if (bitmap) paint(canvas.current!, bitmap, items, selected);
  }, [bitmap, items, selected]);
  async function finish() {
    setBusy(true);
    try {
      const c = canvas.current!;
      paint(c, bitmap!, items);
      const blob = await new Promise<Blob | null>((resolve) =>
        c.toBlob(resolve, "image/png"),
      );
      if (!blob) throw Error("사진을 만들지 못했습니다.");
      const file = new File([blob], "수정.png", { type: "image/png" });
      validate(file);
      const url = owned
        ? await replaceOwned(src, guideId!, file, photos.signal)
        : photos.stage(file);
      apply(url);
      toast(
        owned ? "원본 사진을 교체했습니다." : "초안에 사진을 적용했습니다.",
        { tone: "info" },
      );
      close();
    } catch (e) {
      toast(e instanceof Error ? e.message : "다시 시도해 주세요.", {
        tone: "error",
      });
      setBusy(false);
    }
  }
  function point(e: React.PointerEvent<HTMLCanvasElement>) {
    const c = e.currentTarget,
      r = c.getBoundingClientRect();
    return {
      x: Math.max(
        0,
        Math.min(c.width, ((e.clientX - r.left) * c.width) / r.width),
      ),
      y: Math.max(
        0,
        Math.min(c.height, ((e.clientY - r.top) * c.height) / r.height),
      ),
    };
  }
  return (
    <dialog
      ref={dialog}
      className="tt-modal tt-photo"
      onCancel={(ev) => {
        ev.preventDefault();
        if (!busy) close();
      }}
    >
      <h2>사진 편집</h2>
      <div>
        {tools.map((t) => (
          <button
            disabled={busy}
            aria-pressed={tool === t}
            key={t}
            onClick={() => {
              setTool(t);
              select(-1);
            }}
          >
            {t}
          </button>
        ))}
        <button
          disabled={busy || !history.length}
          onClick={() => {
            setItems(history.at(-1)!);
            setHistory(history.slice(0, -1));
            select(-1);
          }}
        >
          실행 취소
        </button>
      </div>
      {error || (!bitmap && "사진 준비 중…")}
      <canvas
        ref={canvas}
        hidden={!bitmap}
        onPointerDown={(e) => {
          if (busy) return;
          const { x, y } = point(e),
            margin = (12 * e.currentTarget.width) / e.currentTarget.clientWidth;
          const index =
            tool === "선택"
              ? items.findLastIndex(
                  (s) =>
                    x >= Math.min(s.u, s.x) - margin &&
                    x <= Math.max(s.u, s.x) + margin &&
                    y >= Math.min(s.v, s.y) - margin &&
                    y <= Math.max(s.v, s.y) + margin,
                )
              : items.length;
          select(index);
          if (index < 0) return;
          const shape = items[index] ?? { tool, x, y, u: x, v: y };
          drag.current = {
            x,
            y,
            shape,
            index,
            move:
              tool === "선택" && Math.hypot(shape.u - x, shape.v - y) > margin,
          };
          e.currentTarget.setPointerCapture(e.pointerId);
          setHistory([...history, items]);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const { x, y } = point(e),
            s = d.shape,
            dx = x - d.x,
            dy = y - d.y;
          const next = [...items];
          next[d.index] = d.move
            ? { ...s, x: s.x + dx, y: s.y + dy, u: s.u + dx, v: s.v + dy }
            : { ...s, u: x, v: y };
          setItems(next);
        }}
        onLostPointerCapture={() => {
          drag.current = null;
        }}
      />
      <p>
        {owned
          ? "적용하면 안내 페이지의 원본 사진이 즉시 교체됩니다."
          : "선택 도구로 영역을 옮기거나 파란 점을 끌어 크기를 조절하세요."}
      </p>
      <footer>
        <button disabled={busy} onClick={close}>
          취소
        </button>
        <button
          disabled={busy || !items.length}
          className="tt-primary"
          onClick={finish}
        >
          {owned ? "원본 교체" : "적용"}
        </button>
      </footer>
    </dialog>
  );
}
