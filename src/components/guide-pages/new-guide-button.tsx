"use client";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";

export function NewGuideButton() {
  const router = useRouter();
  return <Button onClick={() => router.push(`/services/guide-pages/${crypto.randomUUID()}?new=1`)}><Plus />새 안내 문서</Button>;
}
