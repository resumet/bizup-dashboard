"use client";

import { ChevronUp, ExternalLink, Link2, TextQuote } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useMenuData } from "./menu-data";

export function CommonLinksDrawer({ onNavigate }: { onNavigate: () => void }) {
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
        <DropdownMenuItem asChild><Link href="/services/tools/links/phrases" onClick={onNavigate}><TextQuote />공통문구 제작</Link></DropdownMenuItem>
        {links.status === "loading" && <p role="status" className="px-2 py-1.5 text-sm text-muted-foreground">링크를 불러오는 중입니다.</p>}
        {links.status === "error" && <>
          <p role="alert" className="px-2 py-1.5 text-sm">공통 링크를 불러오지 못했습니다.</p>
          <DropdownMenuItem onSelect={(event) => { event.preventDefault(); void links.load(); }}>다시 시도</DropdownMenuItem>
        </>}
        {links.data?.links.map((link) => (
          <DropdownMenuItem key={`${link.label}-${link.url}`} asChild>
            <a href={link.url} target="_blank" rel="noopener noreferrer">
              <span className="min-w-0 flex-1 truncate">{link.label}</span><ExternalLink className="size-3.5" />
            </a>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
