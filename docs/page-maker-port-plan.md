# 상세페이지·대표이미지 편집기

## 소스와 빌드

기존 배포본에서 문서와 화면 로직을 복원해 React 모듈로 분리했다. 원본 TSX와 소스맵은 제공되지 않아 일부 지역 변수는 축약된 이름을 유지한다. 원본 압축파일이나 동기화 스크립트 없이 저장소에서 빌드한다.

- `page-maker/main.jsx`에서 편집기 상태와 실행 취소, 자동 저장을 관리한다.
- `model.js`는 블록 스키마와 문서 변환, `templates.jsx`는 새 문서 기본값을 담당한다.
- `fields.jsx`와 `blocks.jsx`는 각각 입력 패널과 미리보기다. 정가 위치는 가격 필드의 pricePosition과 PriceRow에서 관리한다.
- `storage.js`는 기존 IndexedDB lecture-page-maker의 projects 저장소를 유지한다. `sharing.jsx`는 팀 문서와 잠금을 처리한다.
- `downloads.jsx`, `video.jsx`, `promo.js`는 출력과 모션을 담당한다. 폰트, 3D 렌더러, 배경 제거 모델과 인코더는 public/editor에 보존한다.
- `npm run build:page-maker`로 JS와 CSS를 생성한다. 새 파일과 index.html 변경을 소스와 함께 커밋한다. 생성물은 직접 수정하지 않는다.

## 이전 포팅 기록

## 범위와 배포 제한

- 핸드오프의 정적 편집기 번들을 `/editor/` 전용 화면으로 연결한다.
- 기존 Supabase 로그인 세션을 사용하고, 내부 워크스페이스 사용자만 진입·저장할 수 있게 한다.
- 상세페이지와 대표이미지 문서 종류, 개인 IndexedDB 작업, JSON 가져오기·내보내기를 유지한다.
- 팀 공유함은 전용 `page_maker` 스키마, RLS, 페이지 조각 및 임대 잠금으로 연결한다.
- 모든 작업은 로컬 브랜치에서 검증한다. 운영 DB에 migration을 적용하거나 GitHub에 push, Vercel 배포하지 않는다.

## 단계

1. 정적 번들 및 모델 자산을 로컬 앱에 배치하고 상대 URL, MIME, 캐시와 WASM 로딩을 확인한다.
2. 편집기 진입을 기존 로그인과 내부 사용자 정책으로 보호하고, JSON/IndexedDB 기능을 확인한다.
3. `window.claude` 호환 shim을 작성해 기존 쿠키 기반 Supabase 브라우저 세션, 사용자 권한, 다운로드를 연결한다.
4. `page_maker` 스키마/RLS/임대 함수를 위한 migration을 추가하고 로컬 Supabase에서만 적용·검증한다.
5. 팀 공유 저장·열기·동시 편집 잠금·복사본 편집 및 재접속을 검증한다.
6. 상세페이지와 대표이미지 출력, 이미지 배경 제거, GIF/MP4 등 편집기 기능을 로컬 브라우저에서 점검한다.

## 현재 상태

- `feat/page-maker-editor` 로컬 브랜치 생성.
- 핸드오프 `editor/` 자산 73개(약 42.6 MB)를 `public/editor/`에 복사.
- Supabase CLI 의존성이 설치돼 migration 파일을 CLI로 생성했다. 로컬 Supabase DB 실행은 Docker/Podman이 없어 아직 확인하지 못했다.
- 앱 진입, shim 빌드, Next production build, migration layout 검사는 통과.
- shim은 workspace_members의 첫 workspace를 사용한다. 여러 워크스페이스 선택 UI는 후속 구현 필요.
- 운영 반영 승인 후 `20261220080222_page_maker_editor.sql`을 적용했다. 기존 public API의 호출자 권한 뷰와 RPC를 사용하므로 추가 스키마 노출이 필요 없다.
- `supabase/config.toml`은 CLI `init`으로 만들었고, 로컬 API의 `api.schemas`에 `page_maker`를 추가했다. 이 설정은 로컬 Supabase 전용이며 운영 프로젝트 설정에는 적용하지 않는다.
- Docker/Podman이 설치되지 않아 실제 DB migration, RLS, Realtime, 동시 편집 잠금은 미검증.

## 구현 및 로컬 검증 기록

- `public/editor/`의 전달 자산 73개를 원본과 대조했다. 누락은 없으며, 원본과 다른 파일은 `index.html` 하나뿐이다. 이 파일에는 Supabase 설정과 shim을 앱 번들보다 먼저 로드하는 태그 및 `/editor/` 상대 경로 기준이 추가됐다.
- `window.claude` shim은 기존 Supabase 브라우저 쿠키 세션, workspace membership, 페이지 JSON 조각, 공유 목록, Realtime 변경 알림, 편집 잠금, 파일 다운로드를 연결한다. 팀원 이름은 `personnel_directory`와 로그인 표시명에서 workspace 범위로 읽는다.
- RLS는 workspace 단위로 적용한다. 임대 키도 `(workspace_id, path)`로 분리해 다른 워크스페이스의 같은 문서 ID가 충돌하지 않게 한다. 페이지 생성자와 workspace는 업데이트로 바꿀 수 없고, 관리자 삭제 함수는 인증된 역할에 실행 권한을 부여한다.
- `npm run page-maker:verify-assets`, `npm run page-maker:verify-migration`, `npm run build` 통과.
- `npm run page-maker:verify-static-editor`는 Chrome에서 편집기 렌더링, 5종 글꼴 로드, 상세페이지 블록 추가·실행 취소·다시 실행, PNG/JPG 출력 선택, 블록별 ZIP 내보내기, 섹션 GIF/MP4, 대표이미지에서 MODNet 배경 제거, 무료·유료 둘 다일 때 9개 출력이 담긴 ZIP(OG 포함), OG 1200×600 PNG, IndexedDB 재조회와 새로고침 후 유지까지 확인한다. 팀 공유는 끄고 Supabase 요청 없이 로컬로 실행한다.
- `npm run page-maker:verify-sync`는 원본 번들 동기화 시 `claude-shim.js`와 모델 파일을 보존하고, 설정·shim·모듈 번들 순서를 복원하는지 확인한다.
- `npm run page-maker:verify-json-import`는 JSON 파일 선택을 통해 kind가 생략된 상세페이지를 가져와 page로 처리하고 기존 cover 블록을 제거하는지, 대표이미지 kind와 단일 cover 블록을 보존해 블록 목록 없이 여는지 확인한다.
- 로컬 HTTP 확인에서 Next.js 기본 경로 정규화와 `/editor` → `/editor/` 사용자 정의 redirect가 충돌해 순환하는 것을 발견했다. 사용자 정의 redirect를 제거하고 정적 편집기 안에 `<base href="/editor/">`를 지정해 해결했다. 로그인 화면 리다이렉트와 정적 편집기 HTML 보호, 설정 응답, JS/CSS/WASM/MODNet 자산의 응답·캐시·MIME을 확인했다.
- 실제 Supabase 로컬 인스턴스가 없어서 CLI migration 적용, PostgREST schema 노출, 실시간 구독 및 두 브라우저 간 잠금 검증은 아직 할 수 없다. Docker 없이 시작되는 PGlite로 migration SQL 문법과 RLS/격리 동작을 검증한다.
- 사용자가 운영 반영을 명시적으로 요청하기 전에는 GitHub push, Vercel 배포, 연결된 Supabase 프로젝트 변경을 하지 않는다.
