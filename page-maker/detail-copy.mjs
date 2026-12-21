export function giftHeading(count = "12", amount = "000") {
  return {
    eyebrow: "ONLY FOR MEMBERS",
    image: "builtin:gift",
    badge: "SPECIAL OFFER",
    small: "유료 수강생만을 위한",
    title: `특별혜택 *${count}가지*`,
    desc: `총 *${amount}만원* 상당의 자료를 수강생에게만 드립니다.`,
  };
}

export function courseNotice(offline = false) {
  return {
    items: [
      {text:"강의 일정은 사정에 따라 변경될 수 있으며, 변경 시 미리 안내드립니다."},
      ...(offline ? [{text:"오프라인 실습은 다시보기가 제공되지 않습니다."}] : []),
      {text:"라이브에 참여하지 못한 분께는 다시보기를 제공합니다."},
    ],
  };
}
