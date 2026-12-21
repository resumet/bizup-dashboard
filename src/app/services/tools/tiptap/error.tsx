"use client";
import { Button } from "@/components/ui/button";

export default function EditorError({ retry }: { retry: () => void }) {
  return (
    <main className="mx-auto max-w-xl space-y-4 p-10">
      <p role="alert">편집기를 열지 못했습니다.</p>
      <Button onClick={() => retry()}>다시 시도</Button>
    </main>
  );
}
