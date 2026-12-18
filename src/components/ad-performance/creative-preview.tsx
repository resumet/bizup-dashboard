"use client";
import { useState } from "react";
import Image from "next/image";
import { Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { CreativeMedia } from "@/lib/ad-creative/media";

function preview(url: string, image: string) {
  if (!url) return null;
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  if (u.hostname === "drive.google.com") {
    const id =
      u.pathname.match(/\/d\/([\w-]+)/)?.[1] ?? u.searchParams.get("id");
    if (id && /^[\w-]+$/.test(id))
      return {
        src: "https://drive.google.com/file/d/" + id + "/preview",
        image: false,
      };
  }
  if (["www.youtube.com", "youtube.com", "youtu.be"].includes(u.hostname)) {
    const id = u.searchParams.get("v") ?? u.pathname.split("/").pop();
    if (id && /^[\w-]{11}$/.test(id))
      return { src: "https://www.youtube.com/embed/" + id, image: false };
  }
  if (
    ["www.instagram.com", "instagram.com"].includes(u.hostname) &&
    /^\/(p|reel)\/[\w-]+\/?$/.test(u.pathname)
  )
    return {
      src: "https://www.instagram.com" + u.pathname.replace(/\/$/, "") + "/embed/",
      image: false,
    };
  if (image === url || /\.(png|jpe?g|webp)$/i.test(u.pathname))
    return { src: url, image: true };
  return null;
}
export function creativeThumbnail(ad: CreativeMedia) {
  if (ad.image) return ad.image;
  const player = preview(ad.url, "");
  if (player?.image) return player.src;
  if (player?.src.startsWith("https://www.youtube.com/embed/"))
    return `https://i.ytimg.com/vi/${player.src.split("/").pop()}/hqdefault.jpg`;
  const driveId = player?.src.match(/drive\.google\.com\/file\/d\/([\w-]+)/)?.[1];
  return driveId ? `https://drive.google.com/thumbnail?sz=w960&id=${driveId}` : "";
}
export function CreativePreview({ ad }: { ad: CreativeMedia }) {
  const [playing, setPlaying] = useState(false);
  const player = preview(ad.url, ad.image);
  const video = player && !player.image ? player.src : "";
  const thumbnail = creativeThumbnail(ad).replace("drive.google.com/thumbnail?sz=w256", "drive.google.com/thumbnail?sz=w960");
  const poster = player?.image ? player.src : thumbnail || (
    video.startsWith("https://www.youtube.com/embed/") ? `https://i.ytimg.com/vi/${video.split("/").pop()}/hqdefault.jpg` : ""
  );
  return <>
    <div className="grid min-h-48 shrink-0 place-items-center overflow-hidden rounded-lg bg-muted">
      {playing && video ? (
        <iframe title={ad.name} src={video + "?autoplay=1"} allow="autoplay; fullscreen" allowFullScreen className="aspect-video w-full" />
      ) : poster ? (
        <Image unoptimized width={960} height={540} src={poster} alt={ad.name} className="max-h-[55dvh] w-full object-contain" />
      ) : <p>미리보기를 제공하지 않는 소재입니다.</p>}
    </div>
    <div className="flex flex-wrap items-center gap-4">
      {video && <Button type="button" variant="outline" onClick={() => setPlaying(!playing)}>
        {playing ? "영상 닫기" : <><Play />영상 재생</>}
      </Button>}
      {ad.url && <a href={ad.url} target="_blank" rel="noopener noreferrer" className="text-sm underline">원본 링크 열기</a>}
    </div>
  </>;
}
