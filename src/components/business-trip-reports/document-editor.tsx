"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import {
  purposeText,
  receiptUrl,
  tripDocumentSchema,
  tripPurposes,
  type TripDocument,
} from "@/lib/business-trip-reports/document";
import type { BusinessTripReport } from "@/lib/business-trip-reports/types";
import { TripDocumentView } from "./trip-document-view";

type Item = {
  id: string;
  label: string;
  image: string;
  file?: File;
  preview?: string;
};
const selectClass = "h-9 w-full rounded-md border bg-background px-2 text-sm";

async function uploadFile(file: File) {
  if (file.size <= 4 * 1024 * 1024) return file;
  const bitmap = await createImageBitmap(file);
  try {
    const ratio = Math.min(1, 2200 / Math.max(bitmap.width, bitmap.height));
    const canvas = window.document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
    canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
    canvas
      .getContext("2d")!
      .drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", 0.85),
    );
    if (!blob || blob.size > 4 * 1024 * 1024)
      throw new Error(
        "이미지를 줄이지 못했습니다. 더 작은 이미지를 선택해 주세요.",
      );
    return new File([blob], "receipt.webp", { type: "image/webp" });
  } finally {
    bitmap.close();
  }
}

export function TripDocumentEditor({
  initial,
  names,
  today,
  defaultName,
  canSetPayment,
}: {
  initial?: BusinessTripReport;
  names: string[];
  today: string;
  defaultName: string;
  canSetPayment: boolean;
}) {
  const router = useRouter();
  const draftId = useRef(initial?.id ?? "");
  const doc = initial?.document;
  const [overview, setOverview] = useState<Omit<TripDocument, "receipts">>(
    doc ?? {
      name: defaultName,
      writtenOn: today,
      companions: "",
      destination: "",
      from: today,
      until: today,
      instructor: "",
      purpose: "릴스촬영",
      otherPurpose: "",
    },
  );
  const [items, setItems] = useState<Item[]>(
    doc?.receipts.map((r) => ({ ...r, id: r.image.split("/")[1] })) ?? [],
  );
  const [cost, setCost] = useState(String(initial?.finalCost ?? 0));
  const [paid, setPaid] = useState(initial?.paymentCompleted ?? false);
  const [busy, setBusy] = useState("");
  const urls = useRef(new Set<string>());
  useEffect(() => {
    const active = urls.current;
    return () => active.forEach((url) => URL.revokeObjectURL(url));
  }, []);
  function field<K extends keyof typeof overview>(
    key: K,
    value: (typeof overview)[K],
  ) {
    setOverview((prev) => ({ ...prev, [key]: value }));
  }
  function changeItem(id: string, values: Partial<Item>) {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...values } : item)),
    );
  }
  function attach(item: Item, file?: File | null) {
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      toast("JPG, PNG, WebP 이미지를 선택해 주세요.", { tone: "error" });
      return;
    }
    if (item.preview) {
      URL.revokeObjectURL(item.preview);
      urls.current.delete(item.preview);
    }
    const preview = URL.createObjectURL(file);
    urls.current.add(preview);
    changeItem(item.id, { file, preview, image: "" });
  }
  const preview: TripDocument = {
    ...overview,
    receipts: items.map((r) => ({
      label: r.label,
      image: r.preview || r.image,
    })),
  };
  async function save(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    try {
      if (items.some((r) => !r.file && !r.image))
        throw new Error("각 영수증 항목에 이미지를 첨부해 주세요.");
      if (!draftId.current) draftId.current = crypto.randomUUID();
      const id = draftId.current;
      const candidate = {
        ...overview,
        otherPurpose: overview.purpose === "기타" ? overview.otherPurpose : "",
        receipts: items.map((r) => ({
          label: r.label,
          image: r.image || `${id}/${r.id}`,
        })),
      };
      const validation = tripDocumentSchema.safeParse(candidate);
      if (!validation.success)
        throw new Error(validation.error.issues[0].message);
      setBusy("저장 중");
      const receipts: TripDocument["receipts"] = [];
      for (const [i, item] of items.entries()) {
        let image = item.image;
        if (!image && item.file) {
          setBusy(`영수증 저장 중 (${i + 1}/${items.length})`);
          const form = new FormData();
          form.set("file", await uploadFile(item.file));
          const response = await fetch(
            `/api/business-trip-reports/${id}/receipts`,
            { method: "POST", body: form },
          );
          const body = await response.json();
          if (!response.ok)
            throw new Error(body.message || "이미지 저장에 실패했습니다.");
          image = body.image;
          changeItem(item.id, { image });
        }
        receipts.push({ label: item.label, image });
      }
      const document = { ...validation.data, receipts };
      const response = await fetch(
        initial
          ? `/api/business-trip-reports/${id}`
          : "/api/business-trip-reports",
        {
          method: initial ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title:
              `${document.destination} · ${document.instructor} ${purposeText(document)}`.slice(
                0,
                200,
              ),
            finalCost: Number(cost),
            paymentCompleted: paid,
            document,
            ...(initial ? { version: initial.version } : { draftId: id }),
          }),
        },
      );
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.message || "보고서를 저장하지 못했습니다.");
      toast("출장보고서를 저장했습니다.");
      router.push(`/services/business-trip-reports/${body.id}`);
      router.refresh();
    } catch (err) {
      toast(
        err instanceof Error ? err.message : "보고서를 저장하지 못했습니다.",
        { tone: "error" },
      );
    } finally {
      setBusy("");
    }
  }
  return (
    <div className="grid items-start gap-6 xl:grid-cols-2">
      <form
        onSubmit={save}
        className="rounded-xl border bg-background p-5 sm:p-7"
      >
        <fieldset disabled={!!busy} className="space-y-6">
          <section className="space-y-4">
            <h2 className="text-lg font-semibold">1. 출장개요</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              {(
                [
                  ["name", "이름"],
                  ["writtenOn", "작성일"],
                  ["companions", "동행자"],
                  ["destination", "출장지"],
                  ["from", "출장 시작일"],
                  ["until", "출장 종료일"],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="grid gap-1.5 text-sm">
                  {label}
                  <Input
                    type={
                      ["from", "until", "writtenOn"].includes(key)
                        ? "date"
                        : "text"
                    }
                    required={key !== "companions"}
                    min={key === "until" ? overview.from : undefined}
                    maxLength={
                      key === "name" ? 100 : key === "companions" ? 400 : 200
                    }
                    value={overview[key]}
                    onChange={(e) => field(key, e.target.value)}
                  />
                </label>
              ))}
              <label className="grid gap-1.5 text-sm">
                강사
                <select
                  aria-label="강사"
                  className={selectClass}
                  required
                  value={overview.instructor}
                  onChange={(e) => field("instructor", e.target.value)}
                >
                  <option value="">강사 선택</option>
                  {[
                    ...new Set([...names, ...(doc ? [doc.instructor] : [])]),
                  ].map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1.5 text-sm">
                출장목적
                <select
                  aria-label="출장목적"
                  className={selectClass}
                  value={overview.purpose}
                  onChange={(e) =>
                    field("purpose", e.target.value as TripDocument["purpose"])
                  }
                >
                  {tripPurposes.map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </select>
              </label>
            </div>
            {overview.purpose === "기타" && (
              <label className="grid gap-1.5 text-sm">
                기타 출장목적
                <Input
                  required
                  maxLength={500}
                  value={overview.otherPurpose}
                  onChange={(e) => field("otherPurpose", e.target.value)}
                />
              </label>
            )}
          </section>
          <section className="space-y-3 border-t pt-5">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">2. 경비 영수증</h2>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  setItems((prev) => [
                    ...prev,
                    { id: crypto.randomUUID(), label: "", image: "" },
                  ])
                }
              >
                영수증 추가
              </Button>
            </div>
            {items.map((item, i) => (
              <div
                key={item.id}
                className="space-y-3 rounded-lg border p-3"
                onPaste={(e) => {
                  const image = Array.from(e.clipboardData.items).find((it) =>
                    it.type.startsWith("image/"),
                  );
                  if (image && !busy) {
                    e.preventDefault();
                    attach(item, image.getAsFile());
                  }
                }}
              >
                <label className="grid gap-1 text-sm">
                  {i + 1}. 항목 이름
                  <Input
                    required
                    maxLength={100}
                    value={item.label}
                    onChange={(e) =>
                      changeItem(item.id, { label: e.target.value })
                    }
                  />
                </label>
                <div
                  tabIndex={0}
                  role="group"
                  aria-label={`${i + 1}번 영수증 이미지 붙여넣기`}
                  className="space-y-2 rounded-md border border-dashed p-3 text-sm focus-visible:ring-2"
                >
                  이 영역을 클릭하고 이미지를 붙여넣거나 파일을 선택해 주세요.
                  <Input
                    type="file"
                    aria-label={`${i + 1}번 영수증 파일 선택`}
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => {
                      attach(item, e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setItems((prev) => prev.filter((r) => r.id !== item.id))
                  }
                >
                  항목 제거
                </Button>
              </div>
            ))}
          </section>
          <label className="grid gap-1 text-sm">
            최종 비용 (원)
            <Input
              type="number"
              required
              min="0"
              step="1"
              value={cost}
              onChange={(e) => setCost(e.target.value)}
            />
          </label>
          {canSetPayment && (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={paid}
                onChange={(e) => setPaid(e.target.checked)}
              />
              비용 지급 완료
            </label>
          )}
          <Button type="submit">{busy || "출장보고서 저장"}</Button>
        </fieldset>
      </form>
      <aside className="space-y-2 xl:sticky xl:top-20 xl:max-h-[85vh] xl:overflow-auto">
        <h2 className="font-semibold">미리보기</h2>
        <TripDocumentView
          document={preview}
          imageUrl={(image) =>
            image.startsWith("blob:")
              ? image
              : receiptUrl(initial?.id ?? "", image)
          }
        />
      </aside>
    </div>
  );
}
