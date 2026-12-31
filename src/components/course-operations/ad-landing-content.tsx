/* eslint-disable @next/next/no-img-element -- Operator-uploaded artwork keeps its original aspect ratio. */
import { CompanyFooter } from "./company-footer";
import { TestApplication } from "./ad-landing-completion";
import { Button } from "@/components/ui/button";
import { marketingText } from "@/lib/course-ad-landings/model";
import { youtubeId } from "@/lib/post-sales/model";
import styles from "./ad-landing-actions.module.css";

export function AdLandingContent({name,images,notice,ready,action,selectedImage,previewChat,youtubeUrl,coverUrl,instructorName,webinarAt,popupPreview,showSignupTest}:{
  showSignupTest?: boolean;
  coverUrl?: string; instructorName?: string | null; webinarAt?: string | null; popupPreview?: boolean;
  youtubeUrl?: string;
  previewChat?: string;
  name:string; images:string[]; notice:string; ready:boolean; action?:string; selectedImage?:string | null;
}) {
  const video = youtubeId(youtubeUrl?.trim() ?? "");
  const date = webinarAt ? new Date(webinarAt) : null;
  const when = date && Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat("ko-KR", {
    timeZone:"Asia/Seoul",year:"numeric",month:"long",day:"numeric",weekday:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23",
  }).format(date) : "";
  return <article className="mx-auto w-full max-w-2xl bg-background">
    {coverUrl && <img data-landing-cover="true" src={coverUrl} alt={name+" 대표 이미지"} className="block w-full" />}
    <header className="space-y-2 p-5">
      <h1 className="break-keep text-2xl font-bold leading-snug">{name}</h1>
      {instructorName && <p className="font-semibold">{instructorName}</p>}
      {when && <time className="block text-sm text-muted-foreground" dateTime={webinarAt ?? undefined}>{when}</time>}
      <div className="pt-3">
        <Button type="submit" form="ad-landing-application" disabled={!action || !ready}
          className="h-14 w-full bg-[#fee500] text-lg font-bold text-black hover:bg-[#f5db00]">
          지금 바로 신청하기
        </Button>
      </div>
      {showSignupTest && <div className="space-y-2 pt-2">
        <Button asChild className="h-14 w-full bg-blue-600 text-lg font-bold text-white hover:bg-blue-700">
          <a href="https://www.bizupclass.com/free-courses/fa51c466-5177-430b-b1b8-9aa391341fa2?channel=ownpaid&amp;media=BOWshA&amp;auto_click=true"
            rel="nofollow" aria-describedby="signup-test-notice">무료로 신청하기 (테스트)</a>
        </Button>
        <p id="signup-test-notice" className="text-sm leading-6 text-muted-foreground">
          <strong className="text-foreground">실제 신청이 진행되는 테스트 버튼입니다.</strong>{" "}
          로그인 상태에서는 누르면 바로 신청이 진행됩니다. 비로그인 상태에서는 카카오 로그인 후 신청이 진행됩니다. 비즈업클래스는 무료 강의 신청 시 개인정보 수집 및 마케팅 메시지 수신에 동의한 것으로 간주합니다.
        </p>
      </div>}
    </header>
    {video && <iframe className="block aspect-video w-full border-0 bg-black" title={name + " 소개 영상"}
      src={`https://www.youtube-nocookie.com/embed/${video}?playsinline=1`}
      allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; web-share"
      referrerPolicy="strict-origin-when-cross-origin" allowFullScreen />}

    {images.map((url,index)=><img data-detail-image="true" key={url} src={url} alt={name + " 상세 이미지 " + (index+1).toLocaleString("ko-KR")}
      className={url === selectedImage ? "block w-full bg-blue-200 p-2 outline-2 -outline-offset-2 outline-blue-500" : "block w-full"} />)}
    {notice && <p className="whitespace-pre-wrap break-words px-5 py-4">{notice}</p>}
    <form id="ad-landing-application" method="post" action={action} className={`space-y-3 border-t bg-background p-5 ${action || popupPreview ? styles.dock : ""}`}>
      {ready && <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="marketing" disabled={!action} className="mt-1"/>{marketingText}</label>}
      <Button type="submit" disabled={!action || !ready} className="h-12 w-full bg-[#fee500] text-base font-bold text-black hover:bg-[#f5db00]">{ready ? "카카오톡으로 신청하기" : "카카오 신청 준비 중"}</Button>
      {previewChat !== undefined && <div id="test-application"><TestApplication name={name} chat={previewChat} /></div>}
    </form>
    {(action || popupPreview) && <a className={styles.chat} href="http://pf.kakao.com/_xomzxgn/chat" target="_blank" rel="noopener noreferrer" aria-label="카카오톡 채널 상담하기 (새 창)" title="카카오톡 상담">
      <svg aria-hidden="true" viewBox="0 0 32 32" width="30" height="30">
        <path fill="#351d1c" d="M16 4C8.3 4 2 8.8 2 14.8c0 3.8 2.6 7.1 6.5 9l-1.4 5.1c-.1.5.3.7.7.4l6.1-3.9 2.1.2c7.7 0 14-4.8 14-10.8S23.7 4 16 4Z"/>
        {[10,16,22].map(cx=><circle key={cx} cx={cx} cy="15" r="1.6" fill="#fee500"/>)}
      </svg>
    </a>}
    <div className="space-y-5 border-t px-5 py-6 text-sm leading-6 text-muted-foreground">
      <section className="space-y-2">
        <h2 className="font-semibold text-foreground">마케팅 수신 동의</h2>
        <p>마케팅 수신에 동의하면 다음과 같은 안내를 받을 수 있습니다.</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>신청 여부와 관계없이 제공되는 무료 강의·라이브·이벤트 안내</li>
          <li>쿠폰, 무료입장권, 체험권, 혜택 제공 및 소멸 안내</li>
          <li>향후 진행 예정인 관련 강좌·프로그램 안내</li>
          <li>참여 유도를 위한 일정 안내 및 리마인드 메시지</li>
        </ul>
        <p>위 메시지는 본 서비스 운영 및 혜택 제공을 위한 목적으로 발송되며, 일부 알림은 마케팅·홍보 목적의 내용을 포함할 수 있습니다.</p>
      </section>
      <section className="space-y-2">
        <h2 className="font-semibold text-foreground">면책조항</h2>
        <p>저희는 금전적 이득을 약속하지 않습니다.<br />
          제시된 모든 지표는 통화나 수익이 아닌 도달 범위, 노출 수 등 참여 관련 지표입니다.<br />
          이 강의는 &apos;단기간에 부자 되기&apos;가 아닌, 교육 과정과 습득 가능한 기술을 설명합니다.<br />
          저희는 결과가 사용자의 노력과 적용에 따라 달라진다는 면책 조항을 포함했습니다.</p>
      </section>
    </div>
    <CompanyFooter />
  </article>;
}
