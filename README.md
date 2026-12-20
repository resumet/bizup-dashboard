# BizUp 서비스 대시보드

비즈업 운영 서비스들을 카드형 플러그인으로 제공하고, 첫 번째 서비스로 수강생 명단 분석을 구현하는 Next.js 애플리케이션입니다.

## 로컬 실행

```powershell
npm install
Copy-Item .env.example .env.local
npm run dev
```

Supabase 없이도 현재 대시보드와 가져오기 진입 UI를 확인할 수 있습니다. 실제 인증과 데이터 저장을 연결하려면 `.env.local`에 Supabase 값을 입력하고 [DB 마이그레이션 안내](docs/database-migrations.md)에 따라 연결할 프로젝트와 적용할 변경을 확인하세요.

## 콘텐츠 관리와 PDF 가져오기

`/services/content-management`의 인스타그램·유튜브 탭에서 관리합니다. 강의별 공개 작성 페이지의 **PDF 업로드**에서 PDF를 변환하고, 목차·검색·원본 대조로 확인한 내용을 본문에 추가한 뒤 저장합니다. 이전 관리 주소는 해당 탭으로 연결됩니다.

PDF 변환에는 새 DB 마이그레이션이 필요합니다. Vercel에서는 Workflow가 격리된 Sandbox에서 Python 파서를 자동 실행하며 별도 워커 서버가 필요하지 않습니다. 원본과 파생 파일은 비공개 저장하며 업로드는 Storage에 직접 전송합니다. 별도 워커 운영, 테스트와 오류 복구 절차는 [PDF 워커 안내](pdf-worker/README.md)를 참고하세요.

## Supabase 초기 설정

1. [DB 마이그레이션 안내](docs/database-migrations.md)에 따라 대상 Supabase 프로젝트를 연결합니다.
2. `supabase db push --linked --dry-run`으로 적용할 변경을 검토한 뒤 `supabase db push --linked`로 새 마이그레이션만 적용합니다. 현재 운영 DB는 `202609290002_production_baseline.sql` 기준 이력으로 관리하므로 기준 파일을 다시 실행하지 않습니다. `supabase/migrations_archive/20260929`는 과거 기록·테스트용이며 배포 대상이 아닙니다. 새 빈 DB의 초기화·별도 설정은 마이그레이션 안내를 따릅니다.
3. `/login`에서 계정을 생성합니다. `resumet@gmail.com`은 최고관리자, 나머지 신규 계정은 사용자 권한으로 공용 워크스페이스에 연결됩니다.
4. `/services/course-roster/new`에서 CSV 또는 XLSX 파일을 검증한 뒤 **명단 저장**을 누릅니다.

`course-files` 버킷은 private이며 20MB 이하의 CSV와 XLSX를 허용합니다. 저장 API는 로그인 세션과 워크스페이스 멤버십을 검증한 뒤 원본 파일, 작업, 파일 버전 및 감사 로그를 기록합니다.

## 현재 구현 범위

- 서비스 대시보드와 상태별 실행 제어 UI
- 수강생 명단 작업 목록과 UTF-8 CSV/XLSX 업로드
- 샘플 형식 자동 컬럼 매핑, 전화번호 정규화, 오류·중복 검증, 마스킹 미리보기
- Supabase 브라우저/서버 클라이언트 기반
- 이메일 로그인/계정 생성과 서버 세션 갱신
- 워크스페이스, 역할, 서비스, 작업, 파일 버전, 학생, 신청, 오류, 감사 로그 스키마와 RLS
- Supabase private Storage 원본 저장과 실패 시 보상 삭제
- Shoong 서버 비밀값 환경변수 계약

## 지원하는 1차 입력 형식

현재 `강의명, 옵션명, 이름, 이메일, 연락처, RS 추천인, 유입 경로, 광고 매체` 구조의 UTF-8 CSV를 지원합니다. 최대 크기는 20MB이며, 원본을 저장하기 전에 서버에서 검증 미리보기를 생성합니다.

제품 전체 요구사항은 `docs/BizUp_Service_Dashboard_PRD_v1.0.md`를 기준으로 합니다.

## 고객별 문자 미리보기

문자 미리보기 DB 구조는 현재 기준 파일에 포함되어 있습니다. 과거 개별 SQL은 다시 실행하지 않으며, DB 변경은 [DB 마이그레이션 안내](docs/database-migrations.md)를 따릅니다. 템플릿 관리의 **미리보기 본문 설정**에서 발송 서비스에 등록된 본문을 `#{고객명}` 등 변수 표기까지 그대로 저장합니다. 본문은 워크스페이스별로 저장되며 실제 발송 서비스의 템플릿을 변경하지 않습니다.

문자 보내기에서 주소록·템플릿·변수를 설정한 뒤 **첫 10명 미리보기**를 누르면 실제 발송과 같은 고객 ID 순서 및 전화번호 중복 제거 기준으로 최대 10명을 표시합니다. 한 명을 선택한 발송은 해당 고객만 표시합니다. 저장된 본문이 없으면 치환 변수만 표시하며, 설정을 변경하면 미리보기를 다시 조회해야 합니다. 이 조회는 문자를 발송하지 않습니다.

## 수강생 명단으로 문자 발송

수강생 명단 발송 DB 구조는 현재 기준 파일에 포함되어 있습니다. 알림톡·문자 자동화에서 주소록 아래 구분선으로 나뉜 **수강생 명단**을 발송 대상으로 선택할 수 있습니다. 분석 완료된 명단의 최신 버전을 읽으며, 전화번호가 중복되면 첫 번째 수강생에게 한 번만 발송합니다. 미리보기는 같은 기준으로 첫 10명을 표시합니다. 발송 요청 시 수신자를 확정하여 이후 명단 수정이 진행 중인 발송에 영향을 주지 않으며, 발송 이력에서 원본 명단과 연결된 결과를 확인할 수 있습니다.

## Vercel 유튜브 다운로드 도구 배포

Vercel에서는 프로젝트 OIDC 인증으로 임시 Sandbox를 생성하여 영상 정보를 확인하고 다운로드를 처리합니다. 별도 서버 주소나 토큰 설정은 필요하지 않으며, 브라우저가 처리 상태를 확인한 뒤 Sandbox에서 파일을 직접 받습니다. 기존 외부 워커가 있다면 `YOUTUBE_DOWNLOAD_WORKER_URL`, `YOUTUBE_DOWNLOAD_WORKER_TOKEN`을 설정하여 사용할 수도 있습니다. 실행 한도와 검증 방법은 [youtube-worker/README.md](youtube-worker/README.md)를 확인합니다.

## 강의 상세페이지 메이커 로컬 운영

광고 상세페이지 편집기는 `/editor`에서 열립니다. 원본 편집기 번들을 갱신할 때는 원본 폴더를 인자로 전달합니다.

```powershell
npm run page-maker:serve-static
node scripts/page-maker/sync-editor.mjs D:\00_Service\lecture-page-maker-handoff\editor
npm run page-maker:verify-sync
npm run page-maker:verify-json-import
npm run page-maker:verify-assets
npm run page-maker:verify-migration
npm run page-maker:verify-static-editor
```

`page-maker:serve-static`은 Docker와 Supabase 연결 없이 편집기를 `http://127.0.0.1:4173/editor/`에서 보여 줍니다. 편집 데이터는 브라우저 IndexedDB에 저장됩니다. 팀 공유·로그인 검증은 포함하지 않습니다. 서버를 종료하려면 실행 중인 터미널에서 `Ctrl+C`를 누릅니다.

동기화 도구는 원본 번들을 `public/editor/`에 교체하고 기존 `claude-shim.js`와 `models/`를 보존합니다. 빌드에서 shim을 다시 생성합니다. 팀 공유는 `public`의 호출자 권한 뷰와 RPC로 `page_maker`에 접근합니다. 별도 스키마 노출 설정은 필요 없습니다.

기존 작업은 원본 편집기의 내 상세페이지에서 문서별로 JSON을 내보낸 뒤 대시보드의 유용한 도구들 → 상세페이지 & 대표이미지 제작 → 내 상세페이지 → 파일 불러오기로 옮깁니다.
