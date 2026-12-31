/* eslint-disable @next/next/no-img-element -- Preserve the original responsive campaign artwork. */
"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Menu,
  X,
} from "lucide-react";
import { landingPath, paidLinkQuery } from "@/lib/course-ad-landings/model";
import type content from "./home-content.json";
import s from "./home.module.css";

const nav = [
  ["클래스", "/courses"],
  ["비즈업클래스", "/about"],
  ["강사진", "/teachers"],
  ["강사지원", "https://forms.gle/Quy7CAzAZWnrwcBW9"],
  ["고객센터", "/support/faqs"],
];

function Header({ origin }: { origin: string }) {
  const [open, setOpen] = useState(false);
  return (
    <header
      className={s.header}
      onKeyDown={(e) => {
        if (e.key === "Escape") setOpen(false);
      }}
    >
      <div className={s.wrap}>
        <Link href="/" onClick={() => setOpen(false)}>
          <img
            src="/home/logo.png"
            width="185"
            height="34"
            alt="비즈업클래스"
          />
        </Link>
        <button
          className={s.toggle}
          aria-label={open ? "메뉴 닫기" : "메뉴 열기"}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? <X /> : <Menu />}
        </button>
        <nav className={open ? s.open : ""}>
          {nav.map(([label, path]) => (
            <a
              key={path}
              href={new URL(path, origin).href}
              target={path.startsWith("https") ? "_blank" : undefined}
              rel="noopener"
            >
              {label}
            </a>
          ))}
          <a className={s.login} href={origin + "/login?redirect=/"}>
            로그인
          </a>
        </nav>
      </div>
    </header>
  );
}

function Carousel({
  teachers = false,
  children,
}: {
  teachers?: boolean;
  children: ReactNode;
}) {
  const strip = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState([true, true]);
  function move(dir: number) {
    const el = strip.current;
    if (!el || el.children.length < 2) return;
    const step =
      (el.children[1] as HTMLElement)?.offsetLeft -
      (el.children[0] as HTMLElement)?.offsetLeft;
    const end = el.scrollWidth - el.clientWidth;
    const left =
      dir > 0 && el.scrollLeft >= end - 1
        ? 0
        : dir < 0 && el.scrollLeft < 1
          ? end
          : el.scrollLeft + dir * step;
    el.scrollTo({ left, behavior: "smooth" });
  }
  useEffect(() => {
    const el = strip.current!;
    const measure = () =>
      setEdges([
        el.scrollLeft < 1,
        el.scrollLeft >= el.scrollWidth - el.clientWidth - 1,
      ]);
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    el.addEventListener("scroll", measure);
    const advance = () => {
      if (
        !el.matches(":hover, :focus-within") &&
        el.scrollWidth > el.clientWidth
      )
        move(1);
    };
    const timer =
      teachers && !matchMedia("(prefers-reduced-motion: reduce)").matches
        ? setInterval(advance, 3500)
        : undefined;
    return () => {
      clearInterval(timer);
      observer.disconnect();
      el.removeEventListener("scroll", measure);
    };
  }, [teachers]);
  return (
    <section className={s.wrap + " " + (teachers ? s.teachers : s.courses)}>
      <div className={s.heading}>
        <h2>
          {teachers ? "비즈업클래스" : "초특급"}{" "}
          <span>{teachers ? "강사진" : "무료 강의"}</span>
        </h2>
        <button
          aria-label="이전"
          disabled={edges[0] && (!teachers || edges[1])}
          onClick={() => move(-1)}
        >
          {teachers ? <ChevronLeft /> : <ArrowLeft />}
        </button>
        <button
          aria-label="다음"
          disabled={edges[1] && (!teachers || edges[0])}
          onClick={() => move(1)}
        >
          {teachers ? <ChevronRight /> : <ArrowRight />}
        </button>
      </div>
      <div className={s.strip} ref={strip}>
        {children}
      </div>
    </section>
  );
}

export function Storefront({
  data,
  origin,
}: {
  data: Omit<typeof content, "courses"> & {
    courses: Array<(typeof content.courses)[number] & { title: string }>;
  };
  origin: string;
}) {
  return (
    <>
      <Header origin={origin} />
      <main>
        {!!data.courses.length && (
          <Carousel>
            {data.courses.map((course) => (
              <a
                href={
                  landingPath(course.id, "domestic") +
                  "?" +
                  paidLinkQuery("kakao")
                }
                key={course.id}
              >
                <img src={course.thumbnail} alt={course.title} />
                <div className={s.badges}>
                  {course.productBadge.map((b) => (
                    <span
                      key={b.name}
                      style={{ background: b.color, color: b.textColor }}
                    >
                      {b.name}
                    </span>
                  ))}
                </div>
                <h3>{course.title}</h3>
                <p>
                  {course.teachers.map((t) => t.name).join(", ")}
                  {course.category && " | " + course.category.name}
                </p>
              </a>
            ))}
          </Carousel>
        )}
        <section className={s.reviews}>
          <div className={s.wrap}>
            <h2>
              수강생 <span>성공 후기</span>
            </h2>
            <div className={s.marquee}>
              {[0, 1, 2].map((i) => (
                <div key={i} aria-hidden={i !== 0}>
                  {data.reviews.map((review, j) => (
                    <article key={j}>
                      {review.name} <span aria-label="별점 5점">★★★★★</span>
                      <p>{review.body}</p>
                    </article>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </section>
        <section className={s.wrap + " " + s.about}>
          <div>
            <h3>
              실전 비즈니스의 시작,
              <br />
              <span>비즈업클래스</span>에서 레벨 업 하세요!
            </h3>
            <a href={origin + "/about"}>소개 더 보기</a>
            <img src="/home/rocket.png" alt="" />
          </div>
        </section>
        {!!data.teachers.length && (
          <Carousel teachers>
            {data.teachers.map((t) => (
              <a key={t.id} href={origin + "/teachers/" + t.id}>
                <img src={t.profile} alt={t.name} loading="lazy" />
                <div>
                  {t.name}
                  {t.category && <p>{t.category.name}</p>}
                </div>
              </a>
            ))}
          </Carousel>
        )}
      </main>
      <aside className={s.quick}>
        <button
          aria-label="맨 위로"
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
        >
          <ArrowUp strokeWidth={4} />
        </button>
        <a
          href="http://pf.kakao.com/_xomzxgn/chat"
          target="_blank"
          rel="noopener noreferrer"
        >
          문의하기
        </a>
      </aside>
    </>
  );
}
