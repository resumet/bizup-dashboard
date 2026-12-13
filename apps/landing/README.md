# 광고 랜딩 앱

GitHub 저장소 `resumet/bizup-dashboard`의 `main`을 사용하는 Vercel 프로젝트는 다음과 같습니다.

| 프로젝트 | 빌드 디렉터리 | 담당 기능 |
| --- | --- | --- |
| bizup-dashboard | 저장소 루트 | 강의별 제작·공개·UTM 생성, Supabase 조회 및 신청 저장, 카카오 인증 |
| bizupclass-landing | apps/landing | 광고 방문자 화면, 정책 페이지, 신청 및 콜백 전달 |

랜딩 앱은 저장소 루트의 공통 UI를 사용합니다. Vercel의 루트 디렉터리 외부 소스 포함 설정을 켭니다. 로컬에서는 저장소 루트에서 `npm ci` 후 `npm run build --workspace @bizup/landing`으로 빌드합니다.

## 데이터와 신청

랜딩 앱은 대시보드의 공개 조회 API에서 공개 중인 강의와 정책 본문을 가져옵니다. 신청 POST와 카카오 콜백을 같은 공개 도메인의 경로로 받아 대시보드 서버로 전달합니다. Supabase 관리자 키와 카카오 시크릿은 대시보드 서버에서 관리합니다. 랜딩 앱의 서버 주소는 기본적으로 `https://bizup-dashboard.vercel.app`이며 로컬 통합 테스트에는 `LANDING_BACKEND_ORIGIN`을 지정해 다시 빌드합니다.

## 운영 도메인 전환

1. `bizupclass.net`의 DNS를 Vercel 랜딩 프로젝트에서 안내하는 값으로 연결하고 HTTPS로 공개 강의와 정책을 확인합니다.
2. 카카오 신청을 사용할 때 기존 카카오 앱의 REST API 키에 `https://bizupclass.net/api/kakao/callback`을 등록하고, 대시보드 Production 환경에 `COURSE_AD_KAKAO_REST_KEY`, `COURSE_AD_KAKAO_CLIENT_SECRET`을 설정합니다.
3. 대시보드 Production 환경에서 `COURSE_AD_PUBLIC_ORIGIN=https://bizupclass.net`을 설정하고 대시보드를 재배포합니다. 기존 `COURSE_AD_LANDING_ORIGIN`은 이전 운영 주소를 가리킵니다.
4. 구글·카카오·네이버 UTM 링크와 기존 광고 주소를 열고, 신청 완료 후 대시보드의 신청 강의·매체·캠페인·광고지면을 확인합니다.

전환을 되돌릴 때는 대시보드의 `COURSE_AD_PUBLIC_ORIGIN`을 해제하고 재배포합니다. 강의·이미지·신청자 데이터 이전은 필요하지 않습니다.
