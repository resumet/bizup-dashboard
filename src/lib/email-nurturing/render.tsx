/* eslint-disable @next/next/no-img-element, @next/next/no-head-element -- Standalone email HTML has no Next.js runtime. */
import * as React from "react";
import { render, toPlainText } from "@react-email/render";
import { contrast, emailColors, highlightStyle } from "./letter-colors";
import { emailVideo } from "./video";
import { fill, link, type Course, type Content, type Settings } from "./model";

export async function renderMail(
  content: Content,
  course: Course,
  settings: Settings,
  name: string,
  base: string,
  ad: boolean,
  token?: string,
  archive = false,
) {
  const root =
    link(base).replace(/\/$/, "") + "/api/email-public/" + (token || "preview");
  const unsubscribe = root + "/unsubscribe";
  const mail = fill(content, course, settings, name, unsubscribe);
  const { highlight_color: highlight, button_color: buttonColor } = emailColors(settings);
  const links: string[] = [];
  function track(href: string) {
    const url = link(href);
    if (!token || url === unsubscribe) return url;
    return root + "/click/" + (links.push(url) - 1);
  }
  const contact = process.env.EMAIL_SENDER_CONTACT?.trim() || "서울특별시 강남구 테헤란로 25길 6-9, 4층 409호 · 010-2975-7490";
  const phone = contact.match(/0\d{1,2}[- ]?\d{3,4}[- ]?\d{4}/)?.[0];
  const address = contact.replace(phone || "", "").replace(/(?:연락처|전화|TEL)\s*[:：]?\s*$/i, "").replace(/^[\s·|,]+|[\s·|,]+$/g, "");
  const footerLink = { color: "#50627c", textDecoration: "underline" };
  const raw = mail.body.split(/\r?\n/);
  function renderLine(line: string, i: number, box = "") {
    const video = emailVideo(line);
    if (video) {
      const destination = track(video.href);
      const thumbnail = video.thumbnail && (
        <img src={video.thumbnail} alt="유튜브 영상 미리보기" width="540"
          style={{ display: "block", width: "100%", maxWidth: 540, height: "auto", border: 0 }} />
      );
      return (
        <div key={i} style={{ margin: "12px 0", maxWidth: 540 }}>
          {video.mp4 && (
            <video controls playsInline preload="none" width="540" poster={video.thumbnail || undefined}
              style={{ display: "block", width: "100%", maxWidth: 540, height: "auto", backgroundColor: "#181818" }}>
              <source src={video.mp4} type="video/mp4" />
              {thumbnail && <a href={destination}>{thumbnail}</a>}
            </video>
          )}
          <a href={destination} target="_blank" rel="noopener noreferrer"
            style={{ display: "block", textDecoration: "none", backgroundColor: "#181818", color: "#ffffff", textAlign: "center" }}>
            {!video.mp4 && thumbnail}
            <span style={{ display: "block", padding: "12px 8px", fontSize: 15, fontWeight: 700, color: "#ffffff" }}>
              {video.videoId ? "▶ 유튜브에서 영상 보기" : "▶ 브라우저에서 영상 보기"}
            </span>
          </a>
        </div>
      );
    }
    const heading = /^#{1,3} +/.test(line);
    const bullet = /^[-•*] +/.test(line);
    const check = /^✅\s*/.test(line);
    const detail = /^(?: {2,}|\t)\S/.test(line);
    const value = line.replace(/^✅\s*/, "").replace(/^(?:#{1,3} +|[-•*] +| {2,}|\t)/, "");
    const parts = value.split(
      /(!?\[[^\]\n]*\]\(https:\/\/[^\s)]+\)|\*\*[^*]+\*\*|https:\/\/[^\s]+)/g,
    );
    return (
      <div
        key={i}
        style={{
          margin: box ? 0 : !line ? "0" : check ? "0 0 6px" : heading ? "0 0 16px" : bullet ? "18px 0 4px" : detail ? "0 0 12px" : "0 0 8px",
          paddingLeft: check ? 29 : bullet || detail ? 21 : 0, textIndent: check ? -29 : bullet ? -21 : 0,
          fontSize: heading ? 21 : 16, fontWeight: heading || bullet || box === "emphasis" ? 700 : 400,
          color: heading || bullet || box === "emphasis" ? "#142238" : "#465975", lineHeight: box ? 1.8 : !line ? "16px" : heading ? 1.45 : 1.75,
          overflowWrap: "anywhere", wordBreak: "keep-all", textWrap: box === "[일정]" || heading || detail ? "balance" : "pretty",
        }}
      >
        {check && <span style={{ display: "inline-block", width: 29, textIndent: 0 }}>✅</span>}
        {bullet && <span style={{ display: "inline-block", width: 21, textIndent: 0 }}>•</span>}
        {line ? (
          parts.map((part, j) => {
            const m = part.match(/^(!?)\[([^\]]*)\]\((https:\/\/[^\s)]+)\)$/);
            if (m?.[1]) {
              const src = link(m[3]);
              // Render a public HTTPS image reference only. Never download external media on the server.
              return (
                <img
                  key={j}
                  alt={m[2]}
                  src={src}
                  referrerPolicy="no-referrer"
                  width="564"
                  style={{ display: "block", width: "100%", maxWidth: 564, height: "auto", borderRadius: 14, margin: "14px auto 18px" }}
                />
              );
            }
            if (m) {
              const button = m[2].match(/^버튼(#[\da-f]{6})?:/i);
              return (
                <a
                  key={j}
                  href={track(m[3])}
                  style={
                    button
                      ? {
                          display: "block",
                          textAlign: "center",
                          backgroundColor: button[1] || buttonColor,
                          color: contrast(button[1] || buttonColor),
                          padding: "16px 12px",
                          margin: "24px 0 8px",
                          fontSize: 17,
                          fontWeight: 700,
                          borderRadius: 14,
                          textDecoration: "none",
                        }
                      : { color: "#2758ec", fontWeight: 700, textDecoration: "underline" }
                  }
                >
                  {m[2].slice(button?.[0].length ?? 0)}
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
              return <strong key={j} style={{...highlightStyle(highlight), fontWeight:700}}>{part.slice(2, -2)}</strong>;
            return part;
          })
        ) : (
          <br />
        )}
      </div>
    );
  }
  const lines: React.ReactNode[] = [];
  let closing = 0;
  for (let i = 0; i < raw.length; i++) {
    const marker = raw[i].trim();
    const table = marker.match(/^\[표 (#[a-f0-9]{6}) (#[a-f0-9]{6}) (#[a-f0-9]{6})\]$/i);
    if (table) {
      closing = Math.max(closing,i+1);
      while(closing<raw.length && raw[closing].trim()!=="[/상자]") closing++;
      const cells=raw.slice(i+1,closing).map(row=>row.split("|"));
      if(closing<raw.length && cells.length && cells.every(row=>row.length===3)){
        lines.push(<table key={"table-"+i} width="100%" cellSpacing="0" style={{tableLayout:"fixed",borderRadius:14,overflow:"hidden",margin:"16px 0",border:"1px solid #dbe0ee"}}>
          <tbody>{cells.map((row,r)=><tr key={r}>{row.map((value,c)=>{
            const Cell=r?"td":"th";
            const bg = !r?table[1]:c===2?table[3]:"#ffffff";
            return <Cell key={c} style={{backgroundColor:bg,color:!r&&c===2?table[2]:contrast(bg),
              fontSize:14,textAlign:"left",padding:"12px 8px",lineHeight:1.7,overflowWrap:"anywhere",wordBreak:"keep-all",
              fontWeight:!r||c!==1?700:400,borderTop:r?"1px solid #dbe0ee":0,borderLeft:r&&c?"1px solid #dbe0ee":0}}>
              {value.trim().split(/(\*\*[^*]+\*\*)/g).map((part,k)=>part.startsWith("**")&&part.endsWith("**")?<strong key={k} style={highlightStyle(highlight, true)}>{part.slice(2,-2)}</strong>:part)}
            </Cell>;
          })}</tr>)}</tbody></table>);
        i=closing;
        continue;
      }
    }
    if (marker === "[비교]" || marker === "[질문]") {
      const compare = marker === "[비교]";
      closing = Math.max(closing, i + 1);
      while (closing < raw.length && raw[closing].trim() !== "[/상자]") closing++;
      const rows = raw.slice(i + 1,closing);
      const split = rows.findIndex(row => row.trim() === "[이후]");
      if (closing < raw.length && (!compare || (split > 0 && split < rows.length - 1))) {
        const groups = compare ? [rows.slice(0,split),rows.slice(split+1)] : rows.filter(row=>row.trim()).map(row=>[row]);
        lines.push(<div key={"group-"+i} style={{margin:"16px 0"}}>
          {groups.map((group,n)=>{
            const before = compare && n === 0;
            return <div key={n} style={{
              padding:"16px 20px", backgroundColor:before?"#f8f9fb":"#f3f5ff",
              borderRadius:compare?(before?"16px 16px 0 0":"0 0 16px 16px"):16,
              marginTop: compare || !n ? 0 : 10,
            }}>
              <div style={{color:before?"#5c6b80":"#4052ef",fontSize:14,fontWeight:700,marginBottom:6}}>
                {compare ? (before ? "BEFORE" : "AFTER") : "Q"+(n+1).toLocaleString("ko-KR")+"."}
              </div>
              {group.map((row,j)=>renderLine(row,j,before?"before":"emphasis"))}
            </div>;
          })}
        </div>);
        i=closing;
        continue;
      }
    }
    if (marker === "[일정]" || marker === "[혜택]") {
      const schedule = marker === "[일정]";
      closing = Math.max(closing, i + 1);
      while (closing < raw.length && raw[closing].trim() !== "[/상자]") closing++;
      if (closing < raw.length) {
        lines.push(
          <div key={"box-" + i} style={{
            backgroundColor: schedule ? "#f4f6f9" : "#eef3ff", borderRadius: 16,
            padding: schedule ? "24px 18px" : "20px",
            textAlign: schedule ? "center" : "left", margin: "16px 0",
          }}>{raw.slice(i + 1, closing).map((row, j) => renderLine(row, j, marker))}</div>,
        );
        i = closing;
        continue;
      }
    }
    lines.push(renderLine(raw[i], i));
  }
  const subject = (ad ? "(광고) " : "") + mail.subject;
  const html = await render(
    <html lang="ko">
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{subject}</title>
      </head>
      <body style={{ margin: 0, backgroundColor: "#ffffff", fontFamily: "Pretendard, Apple SD Gothic Neo, Malgun Gothic, Arial, sans-serif", color: "#182332" }}>
        <div style={{ display: "none", maxHeight: 0, overflow: "hidden" }}>
          {mail.preview}
        </div>
        <table
          role="presentation"
          width="100%"
          cellPadding="0" cellSpacing="0" align="center" style={{ maxWidth: 600, margin: "auto", tableLayout: "fixed" }}
        >
          <tbody>
            <tr>
              <td style={{ padding: "24px 18px" }}>
                {archive && <h1 style={{fontSize:22}}>{mail.subject}</h1>}
                {lines}
                <div style={{ marginTop: 36, borderTop: "1px solid #b5bfcd", padding: "22px 0 8px", textAlign: "center", fontSize: 13, lineHeight: 1.9, color: "#63738b", overflowWrap: "anywhere", wordBreak: "keep-all" }}>
                  <strong style={{ color: "#42536c", fontSize: 14 }}>(주)비즈업클래스</strong>
                  {address && <div>{address}</div>}
                  <div>
                    {phone && <><a style={footerLink} href={"tel:" + phone.replace(/\D/g, "")}>{phone}</a> · </>}
                    <a style={footerLink} href="mailto:bizupclass@bizupclass.com">bizupclass@bizupclass.com</a>
                  </div>
                  {!archive && <><div style={{ margin: "4px 0 8px" }}>{ad ? "이 메일은 비즈업클래스의 광고 이메일 수신에 동의하신 분께 보내드립니다." : "이 메일은 비즈업클래스 무료특강을 신청하신 분께 보내드립니다."}</div>
                  <a style={footerLink} href={unsubscribe} aria-label="광고 이메일 수신거부">수신거부</a>
                  {" · "}<a style={footerLink} href={unsubscribe}>Unsubscribe</a></>}
                  <div style={{ marginTop: 14, fontSize: 12 }}>Sent with Bizup Class</div>
                </div>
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
  return { html, text: toPlainText(html), subject, preview: mail.preview, links, unsubscribe };
}
