"use client";

import {useEffect,useRef,useState} from "react";
import {Play} from "lucide-react";
import {videoEvents} from "@/lib/warmup/participation";

export function ChallengeVideo({url,text,onProgress}:{url:string;text:string;onProgress:(event:typeof videoEvents[number])=>void}){
  const [active,setActive]=useState(false);
  const [failed,setFailed]=useState(false);
  const host=useRef<HTMLDivElement>(null);
  const seen=useRef(new Set<number>());
  const callback=useRef(onProgress);
  useEffect(()=>{callback.current=onProgress;},[onProgress]);
  const source=new URL(url);
  const youtube=/^(?:www\.|m\.)?(?:youtube\.com|youtu\.be)$/.test(source.hostname);
  const vimeo=/^(?:www\.|player\.)?vimeo\.com$/.test(source.hostname);
  const videoId=source.searchParams.get("v")||source.pathname.split("/").filter(Boolean).at(-1);
  function report(percent:number){
    [0,25,50,70,90,100].forEach((value,i)=>{
      if(percent>=value&&!seen.current.has(value)){seen.current.add(value);callback.current(videoEvents[i]);}
    });
  }
  useEffect(()=>{
    const el=host.current;
    if(!active||!el||(!youtube&&!vimeo))return;
    let disposed=false;
    let cleanup=()=>{};
    const timeout=setTimeout(()=>{if(!disposed)setFailed(true);},18000);
    async function start(container:HTMLDivElement){
      if(youtube){
        const {default:player}=await import("youtube-player");
        if(disposed)return;
        const node=document.createElement("div");container.appendChild(node);
        const yt=player(node,{videoId,width:"100%",height:"100%",playerVars:{playsinline:1,autoplay:1}});
        let playing=false;
        yt.on("ready",()=>clearTimeout(timeout));
        yt.on("error",()=>{if(!disposed)setFailed(true);});
        yt.on("stateChange",e=>{playing=e.data===1;if(playing)report(0);if(e.data===0)report(100);});
        const timer=setInterval(async()=>{
          if(!playing)return;
          const [elapsed,duration]=await Promise.all([yt.getCurrentTime(),yt.getDuration()]);
          if(!disposed&&duration)report(elapsed/duration*100);
        },1200);
        cleanup=()=>{clearInterval(timer);void yt.destroy();};
      }else{
        const {default:Player}=await import("@vimeo/player");
        if(disposed)return;
        const player=new Player(container,{url:url.replace("www.vimeo.com/","vimeo.com/") as `https://vimeo.com/${string}`,autoplay:true,responsive:true});
        player.on("play",()=>report(0));
        player.on("timeupdate",e=>report(e.percent*100));
        player.on("ended",()=>report(100));
        player.on("error",()=>{if(!disposed)setFailed(true);});
        cleanup=()=>{void player.destroy();};
        await player.ready();clearTimeout(timeout);
      }
    }
    void start(el).catch(()=>{if(!disposed)setFailed(true);});
    return ()=>{disposed=true;clearTimeout(timeout);cleanup();};
  },[active,url,videoId,youtube,vimeo]);
  if(failed)return <p role="alert">영상을 불러오지 못했습니다. <a href={url} target="_blank" rel="noopener noreferrer" className="underline">원본 영상 열기</a><br/>{text}</p>;
  if(!active)return <button type="button" className="flex aspect-video w-full flex-col items-center justify-center gap-3 rounded-xl bg-slate-900 p-4 text-white" onClick={()=>setActive(true)}>
    <Play size={32} fill="currentColor"/>{text||"영상 재생"}</button>;
  if(youtube||vimeo)return <div ref={host} className={"w-full overflow-hidden rounded-xl bg-black "+(youtube?(url.includes("/shorts/")?"aspect-[9/16]":"aspect-video"):"")} />;
  return <video controls playsInline autoPlay className="max-h-[78vh] w-full rounded-xl" src={url} onPlay={()=>report(0)}
    onTimeUpdate={e=>{const v=e.currentTarget;if(v.duration&&!v.paused)report(v.currentTime/v.duration*100);}} onEnded={()=>report(100)} onError={()=>setFailed(true)} />;
}
