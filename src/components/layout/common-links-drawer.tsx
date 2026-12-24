"use client";

import { ChevronUp, Copy, ExternalLink, Link2 } from "lucide-react";
import { toast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useMenuData } from "./menu-data";

async function copyLink(url: string) {
  try {
    await navigator.clipboard.writeText(url);
    toast("링크를 복사했습니다.");
  } catch {
    toast("링크를 복사하지 못했습니다. 클립보드 권한을 확인해 주세요.", { tone: "error" });
  }
}

export function CommonLinksDrawer() {
  const { links } = useMenuData();

  return (
    <DropdownMenu onOpenChange={(open) => { if (open) void links.load(); }}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="w-full justify-between text-slate-200 hover:bg-white/10 hover:text-white">
          <span className="flex items-center gap-2"><Link2 />공통 링크</span><ChevronUp />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-72">
        <DropdownMenuLabel>공통 링크</DropdownMenuLabel>
        {links.status === "loading" && <p role="status" className="px-2 py-1.5 text-sm text-muted-foreground">링크를 불러오는 중입니다.</p>}
        {links.status === "error" && <>
          <p role="alert" className="px-2 py-1.5 text-sm">공통 링크를 불러오지 못했습니다.</p>
          <DropdownMenuItem onSelect={(event) => { event.preventDefault(); void links.load(); }}>다시 시도</DropdownMenuItem>
        </>}
        {links.data?.links.map((link, index) => (
          <div key={`${index}-${link.url}`} className="flex items-center gap-1">
            <DropdownMenuItem asChild className="min-w-0 flex-1">
              <a href={link.url} target="_blank" rel="noopener noreferrer">
                <span className="min-w-0 flex-1 truncate">{link.label}</span><ExternalLink className="size-3.5" />
              </a>
            </DropdownMenuItem>
            <DropdownMenuItem
              aria-label={`${link.label} 링크 복사하기`}
              title="링크 복사하기"
              className="size-8 shrink-0 cursor-pointer justify-center"
              onSelect={(event) => {
                event.preventDefault();
                void copyLink(link.url);
              }}
            >
              <Copy aria-hidden="true" className="size-3.5" />
            </DropdownMenuItem>
          </div>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
