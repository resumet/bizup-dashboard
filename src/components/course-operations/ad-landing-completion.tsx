"use client";

import { useRef } from "react";
import { CircleCheck, FlaskConical } from "lucide-react";
import { freeChatUrl } from "@/lib/course-ad-landings/model";
import styles from "./ad-landing-completion.module.css";

type Props = { name: string; chat: string };

export function AdLandingCompletion({ name, chat, back, close }: Props & { back?: string; close?: () => void }) {
  const href = freeChatUrl(chat);
  return <div className={styles.stage}>
    <div className={styles.confetti} aria-hidden="true">
      {Array.from({length: 112}, (_, i) => {
        const side = i % 2 ? "left" : "right";
        return <i key={i} style={{
          [side]: ((i * 71) % 353) / 10 + "%", top: ((i * 41) % 79) + "%",
          background: ["#00cc83","#ff65ae","#ffbc4b","#9565ff","#fa895c"][i % 5],
          animationDelay: "-" + (i % 37) / 10 + "s", rotate: (i * 113) % 180 + "deg",
        }} />;
      })}
    </div>
    <section className={styles.card}>
      <div className={styles.check}><CircleCheck size={50} aria-hidden="true" /></div>
      <h1>신청이 완료되었습니다</h1>
      <p><strong>{name}</strong><br />{close ? "테스트 화면입니다. 실제 신청은 접수되지 않습니다." : "강의 신청이 정상적으로 처리되었습니다."}</p>
      {href ? <>
        <p className={styles.guide}>강의 일정과 참여 링크는 단톡방에서 안내합니다.<b>단톡방에 꼭 입장해 주세요!</b></p>
        <a className={styles.join} href={href} target="_blank" rel="noopener noreferrer">단톡방 입장하기</a>
      </> : <p className={styles.guide}>아직 단톡방 입장 링크가 준비되지 않았습니다.<b>{close ? "강의 상세정보에서 무료 단톡방 짧은 주소를 등록해 주세요." : "비즈업클래스에 문의해 주세요."}</b></p>}
      {close ? <button type="button" onClick={close}>랜딩페이지로 돌아가기</button> : <a href={back}>강의 안내로 돌아가기</a>}
    </section>
  </div>;
}

export function TestApplication({name, chat}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  return <>
    <button className={styles.test} type="button" onClick={() => dialog.current?.showModal()}>
      <FlaskConical size={18} /> 가짜 신청하기 (테스트)
    </button>
    <dialog className={styles.dialog} ref={dialog} aria-label="신청 완료 미리보기">
      <AdLandingCompletion name={name} chat={chat} close={() => dialog.current?.close()} />
    </dialog>
  </>;
}
