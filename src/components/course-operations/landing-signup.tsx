"use client";

import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import type { PaidSource } from "@/lib/course-ad-landings/model";

export function LandingSignup({courseId,source,href}:{courseId:string;source:PaidSource;href:string}) {
  const endpoint = "/api/public/ad-landings/" + courseId + "/" + (source === "google" ? "google" : "domestic") + "/metrics?source=" + source;
  const recorded = useRef("");
  useEffect(() => {
    function visit() {
      if (document.visibilityState !== "visible" || recorded.current === endpoint) return;
      recorded.current = endpoint;
      record(endpoint,"visit");
    }
    visit();
    document.addEventListener("visibilitychange",visit);
    return () => document.removeEventListener("visibilitychange",visit);
  },[endpoint]);

  const style = "h-12 w-full bg-[#fee500] text-base font-bold text-black hover:bg-[#f5db00]";
  if (!href) return <Button disabled className={style}>신청 링크 준비 중</Button>;
  return <Button asChild className={style}>
    <a href={href} rel="nofollow" onClick={()=>record(endpoint,"click")}
      onAuxClick={event=>{if(event.button === 1) record(endpoint,"click");}}>카카오톡으로 신청하기</a>
  </Button>;
}

function record(endpoint:string,event:"visit"|"click") {
  // Keep tracking independent of navigation, without cookies or a visitor identifier.
  void fetch(endpoint + "&event=" + event,{method:"POST",keepalive:true,credentials:"omit",referrerPolicy:"origin"})
    .catch(()=>undefined);
}
