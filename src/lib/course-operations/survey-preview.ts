import type { Metadata } from "next";

export function surveyMetadata(kind: "form" | "answers", course: {
  name: string; instructor_name: string | null;
}, image?: string): Metadata {
  const instructor = course.instructor_name?.trim();
  const heading = (instructor ? instructor + " 강사님의 " : "") + course.name.trim();
  const title = course.name.trim() + (kind === "form" ? " 사전질문" : " 사전질문 답변지");
  const description = kind === "form"
    ? heading + " 신청하신 분들은 꼭 작성해주세요. 강사님이 직접 답해주십니다."
    : heading + " 사전질문 답변지";
  const images = image ? [image] : [];
  return {
    title: title + " | 비즈업클래스", description, robots: { index: false, follow: false },
    openGraph: { type: "website", siteName: "비즈업클래스", title, description, images },
    twitter: { card: image ? "summary_large_image" : "summary", title, description, images },
  };
}

// Keep ordinary in-app browsers on the authenticated dashboard.
export function answersPreviewId(path: string, agent: string) {
  const match = /^\/services\/course-operations\/([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})\/chat-room-info\/responses\/?$/i.exec(path);
  if (!match) return null;
  const bot = /kakaotalk-scrap|kakaostory-scrap|KakaoBot|facebookexternalhit|Slackbot|Discordbot|Twitterbot|LinkedInBot|WhatsApp|TelegramBot|SkypeUriPreview|BingPreview|^Kakao(?:Talk|Story)(?:\/[^\s]*)?$/i;
  return bot.test(agent) ? match[1] : null;
}
