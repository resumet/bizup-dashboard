/* eslint-disable @next/next/no-img-element, @next/next/no-head-element -- Standalone email HTML has no Next.js runtime. */
import * as React from "react";
import { render, toPlainText } from "@react-email/render";
import { fill, link, type Course, type Content, type Settings } from "./model";

export async function renderMail(
  content: Content,
  course: Course,
  settings: Settings,
  name: string,
  base: string,
  ad: boolean,
  token?: string,
) {
  const root =
    link(base).replace(/\/$/, "") + "/api/email-public/" + (token || "preview");
  const unsubscribe = root + "/unsubscribe";
  const mail = fill(content, course, settings, name, unsubscribe);
  const links: string[] = [];
  function track(href: string) {
    const url = link(href);
    if (!token || url === unsubscribe) return url;
    return root + "/click/" + (links.push(url) - 1);
  }
  const lines = mail.body.split("\n").map((line, i) => {
    const parts = line.split(
      /(!?\[[^\]\n]*\]\(https:\/\/[^\s)]+\)|\*\*[^*]+\*\*|https:\/\/[^\s]+)/g,
    );
    return (
      <div
        key={i}
        style={{ marginBottom: 8, lineHeight: "1.7", overflowWrap: "anywhere" }}
      >
        {line ? (
          parts.map((part, j) => {
            const m = part.match(/^(!?)\[([^\]]*)\]\((https:\/\/[^\s)]+)\)$/);
            if (m?.[1]) {
              const src = link(m[3]);
              if (
                !src.startsWith(
                  process.env.NEXT_PUBLIC_SUPABASE_URL +
                    "/storage/v1/object/public/course-document-images/email/",
                )
              )
                throw new Error("이메일 이미지 업로드를 사용하세요.");
              return (
                <img
                  key={j}
                  alt={m[2]}
                  src={src}
                  width="540"
                  style={{ width: "100%", maxWidth: 540, height: "auto" }}
                />
              );
            }
            if (m) {
              const button = m[2].startsWith("버튼:");
              return (
                <a
                  key={j}
                  href={track(m[3])}
                  style={
                    button
                      ? {
                          display: "inline-block",
                          background: "#2454cb",
                          color: "white",
                          padding: "12px 18px",
                          borderRadius: 8,
                          textDecoration: "none",
                        }
                      : { color: "#2454cb" }
                  }
                >
                  {m[2].replace(/^버튼:/, "")}
                </a>
              );
            }
            if (part.startsWith("https://"))
              return (
                <a key={j} href={track(part)}>
                  {part}
                </a>
              );
            if (part.startsWith("**") && part.endsWith("**"))
              return <strong key={j}>{part.slice(2, -2)}</strong>;
            return part;
          })
        ) : (
          <br />
        )}
      </div>
    );
  });
  const subject = (ad ? "(광고) " : "") + mail.subject;
  const html = await render(
    <html lang="ko">
      <head>
        <title>{subject}</title>
      </head>
      <body style={{ fontFamily: "Arial, sans-serif", color: "#182332" }}>
        <div style={{ display: "none", maxHeight: 0, overflow: "hidden" }}>
          {mail.preview}
        </div>
        <table
          role="presentation"
          width="100%"
          style={{ maxWidth: 600, margin: "auto" }}
        >
          <tbody>
            <tr>
              <td style={{ padding: 24 }}>
                {lines}
                <hr />
                <p style={{ fontSize: 12 }}>
                  비즈업클래스 · bizupclass@bizupclass.com
                  <br />
                  {process.env.EMAIL_SENDER_CONTACT}
                </p>
                <a href={unsubscribe}>광고 이메일 수신거부</a>
                {token && (
                  <img alt="" width="1" height="1" src={root + "/open"} />
                )}
              </td>
            </tr>
          </tbody>
        </table>
      </body>
    </html>,
  );
  if (Buffer.byteLength(html) > 100000) throw new Error("본문이 너무 깁니다.");
  return { html, text: toPlainText(html), subject, links, unsubscribe };
}
