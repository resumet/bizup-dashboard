import { newId, createBlock } from "./runtime.jsx";
var Ja = () => [
    {
      week: `1주`,
      date: `1월 7일(목) 저녁 8시`,
      mode: `live`,
      title: `OT - 인스타 대행의 일하는 방식`,
      bullets: `숏폼 대행 업무의 전체 흐름: 기획 → 촬영 → 편집
대행사와 프리랜서의 차이
광고주가 기대하는 것과 계약 전 확인할 것
시작 전에 준비할 도구와 계정
내 첫 작업 목표 정하기`,
      note: ``,
    },
    {
      week: `2주`,
      date: `1월 14일(목) 저녁 8시`,
      mode: `live`,
      title: `후킹 - 승부는 첫 1초에 난다`,
      bullets: `시청자가 멈추는 첫 장면의 공통점
첫 문장을 만드는 기본 공식
업종별 후킹 예시 분석
자막과 화면을 함께 설계하는 법
실습: 후킹 문장 10개 만들기`,
      note: ``,
    },
    {
      week: `3주`,
      date: `1월 21일(목) 저녁 8시`,
      mode: `live`,
      title: `기획 - 손님이 움직이는 영상 설계`,
      bullets: `매장의 강점을 찾는 질문법
정보형, 공감형, 현장형 구성 비교
한 번 촬영으로 여러 편 만드는 구성
촬영 전에 콘티 쓰기
실습: 매장 한 곳의 기획안 완성`,
      note: ``,
    },
    {
      week: `4주`,
      date: `1월 28일(목) 저녁 8시`,
      mode: `live`,
      title: `편집 - 컷 편집 기본부터 완성까지`,
      bullets: `편집 앱 기본 설정
컷 편집, 자막, 음악, 효과음
지루한 구간을 줄이는 편집 순서
자주 쓰는 편집 템플릿 만들기`,
      note: ``,
    },
    {
      week: `5주`,
      date: `2월 4일(목) 저녁 8시`,
      mode: `live`,
      title: `광고주 모집 - 문의부터 계약까지`,
      bullets: `나를 소개하는 포트폴리오 구성
광고주에게 보내는 첫 제안 메시지
상담에서 꼭 물어볼 질문
견적서와 계약서 작성
재계약으로 이어지는 보고 방식`,
      note: ``,
    },
  ],
  Ya = `(00만원 상당)`,
  Xa = () => [
    {
      title: `24시간 이용하는 AI 기획
광고주 응대 상담 시스템`,
      value: Ya,
    },
    {
      title: `상담 부담을 덜어주는
CS 전문 상담사 연결 지원`,
      value: Ya,
    },
    {
      title: `수강생 전용
릴스 대행 강의 자료집`,
      value: Ya,
    },
    {
      title: `콘텐츠 기획 시간을 줄여주는
AI 기획 사이트 이용권`,
      value: Ya,
    },
    {
      title: `광고주를 설득하는
실전 레퍼런스 활용권`,
      value: Ya,
    },
    {
      title: `강사가 직접 참여하는
광고주 소통 지원`,
      value: Ya,
    },
    {
      title: `편집·기획·촬영
실전 프로젝트 참여권`,
      value: Ya,
    },
    {
      title: `고객의 시선을 사로잡는
후킹 문장 리스트`,
      value: Ya,
    },
    {
      title: `광고주 영업용
대행사 전용 홈페이지`,
      value: Ya,
    },
    {
      title: `우수 수강생 대상
수강료 페이백 혜택`,
      value: `자세한 기준은 OT에서 안내`,
    },
  ],
  Za = () => [
    {
      title: `숏폼 촬영 현장 실전
강사의 촬영 노하우를 직접 배웁니다`,
      value: Ya,
    },
    {
      title: `촬영 과제 1:1 피드백
완성도를 높일 기회를 제공합니다`,
      value: Ya,
    },
  ],
  Qa = () => ({
    year: 2027,
    month: 1,
    marks: {
      7: 1,
      14: 1,
      21: 1,
      28: 1,
    },
  });
function createProject() {
  return {
    id: newId(),
    name: `숏폼 대행 강의`,
    kind: `page`,
    updatedAt: Date.now(),
    blocks: [
      createBlock(`promo`, `neon`),
      createBlock(`hero`, `blush`),
      createBlock(`price`, `blush`),
      createBlock(`title`, `crimson`, {
        eyebrow: `ONLY FOR MEMBERS`,
        image: `builtin:gift`,
        badge: `SPECIAL OFFER`,
        small: `유료 수강생만을 위한`,
        title: `특별혜택 *12가지*`,
        desc: `총 *000만원* 상당의 자료를 수강생에게만 드립니다`,
      }),
      createBlock(`label`, `crimson`, {
        text: `공통혜택`,
        style: `white`,
        desc: ``,
      }),
      createBlock(`benefits`, `crimson`, {
        items: Xa(),
      }),
      createBlock(
        `label`,
        `crimson`,
        {
          text: `연봉1억반 특별혜택`,
          style: `white`,
          desc: ``,
        },
        [30, 20],
      ),
      createBlock(
        `benefits`,
        `crimson`,
        {
          start: `11`,
          items: Za(),
        },
        [40, 110],
      ),
      createBlock(
        `title`,
        `blush`,
        {
          small: `인스타그램 숏폼 대행`,
        },
        [100, 20],
      ),
      createBlock(`label`, `blush`),
      createBlock(`curriculum`, `blush`, {
        items: Ja(),
      }),
      createBlock(`label`, `blush`, {
        text: `강의일정`,
        style: `white`,
        desc: ``,
      }),
      createBlock(`calendar`, `blush`, {
        months: [
          Qa(),
          {
            year: 2027,
            month: 2,
            marks: {
              4: 1,
            },
          },
        ],
        legend1: `온라인 라이브 강의는 저녁 8시부터 Zoom으로 진행됩니다.`,
      }),
      createBlock(`notice`, `blush`, {
        items: [
          {
            text: `강의 일정은 사정에 따라 변경될 수 있으며, 변경 시 미리 안내드립니다.`,
          },
          {
            text: `라이브에 참여하지 못한 분께는 다시보기를 제공합니다.`,
          },
        ],
      }),
      createBlock(
        `title`,
        `violet`,
        {
          small: `인스타그램 숏폼 대행`,
          title: `연봉1억반`,
        },
        [100, 20],
      ),
      createBlock(`label`, `violet`, {
        text: `커리큘럼`,
        desc: `온라인 Zoom 5회 + 오프라인 1회로 진행됩니다.`,
      }),
      createBlock(`curriculum`, `violet`, {
        items: [
          ...Ja(),
          {
            week: `6주`,
            date: `2월 13일(토) 오후 1시`,
            mode: `offline`,
            title: `현장 실전 촬영 - 직접 찍고 피드백`,
            bullets: `촬영 현장 준비와 동선 잡기
가로·세로 구도와 조명 실습
광고주 역할을 나눠 실전 진행
촬영본 현장 피드백`,
            note: `장소와 준비물은 개강 후 별도로 안내드립니다.`,
          },
        ],
      }),
      createBlock(`label`, `violet`, {
        text: `강의일정`,
        style: `white`,
        desc: `온라인 5회와 오프라인 1회 일정을 확인하세요.`,
      }),
      createBlock(`calendar`, `violet`, {
        months: [
          Qa(),
          {
            year: 2027,
            month: 2,
            marks: {
              4: 1,
              13: 2,
            },
          },
        ],
        legend1: `온라인 라이브 강의 (저녁 8시, Zoom)`,
        legend2: `오프라인 촬영 실습 (오후 1시)`,
      }),
      createBlock(`notice`, `violet`, {
        items: [
          {
            text: `강의 일정은 사정에 따라 변경될 수 있으며, 변경 시 미리 안내드립니다.`,
          },
          {
            text: `오프라인 실습은 다시보기가 제공되지 않습니다.`,
          },
          {
            text: `라이브에 참여하지 못한 분께는 다시보기를 제공합니다.`,
          },
        ],
      }),
    ],
  };
}
export { createProject };
