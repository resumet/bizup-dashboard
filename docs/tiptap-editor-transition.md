# 독립 팁탭 편집기 검증과 전환표

기준 커밋은 `ef4912c9`다. 유용한 도구들의 **팁탭 편집기 테스트** 화면만 새 편집기를 호출한다. 기존 사용처를 바꾸려면 사용자 지시가 필요하다. `src/features/document-editor-v2/adapters.ts`의 전환 설정은 전부 꺼져 있으며, 운영 호출자에 분기를 연결하지 않았다. 설정만 바꿔도 운영이 전환되지 않는다.

## 테스트 문서

- 로그인 후 `/services/tools/tiptap`에서 예시 불러오기, 직접 입력, 사진 편집, 미리보기, 저장, 새로고침을 순서대로 확인한다. 예시는 실데이터를 사용하지 않는다.
- 이 브라우저의 IndexedDB에 사용자 ID별 문서 하나와 사용 중인 파일을 한 트랜잭션으로 보관한다. 새 문서와 예시는 저장할 때 이전 저장본을 교체한다. 다른 탭의 저장본과 버전이 다르면 쓰기를 거절한다. 사이트 데이터 삭제 시 사라진다. 공유 PC에서는 실제 고객 정보를 사용하지 않는다.
- 파일 주소인 `https://draft.invalid/…`는 로컬 보관용 내부 키다. 편집기에 넘기기 전에 저장된 파일을 객체 URL로 복원한다. 이 저장소는 운영 어댑터와 함께 쓰지 않는다. 링크 정보와 외부 사진 읽기는 기존 로그인 권한의 안내 페이지 API를 호출한다. 캠페인 저장과 게시, 안내 페이지 원본 교체, PDF 변환 신청은 테스트 화면에서 호출하지 않는다.

## 운영 전환 대상

공통 호출 대상은 `src/components/course-documents/document-editor.tsx`의 `CourseDocumentEditor`다. 아래 경로는 `src/` 기준이다. 검수 역할은 제안이며 담당자 지정은 전환 시 확정한다.

|순서와 검수 역할|호출자와 옵션|저장과 공개 확인|
|---|---|---|
|1. 캠페인 운영|components/warmup/reading-editor.tsx의 동적 DocumentEditor, guide, 짧은 제목, 닫기 보호|campaignWriter와 현재 일차의 최신 읽을거리 목록, 상위 캠페인 초안 저장. 이미지에 course와 x-warmup 적용. components/warmup/reading.tsx에서 게시 전후 비교|
|2. 안내 페이지 운영|components/guide-pages/guide-editor.tsx, guide, 공유 카드와 버전 보존|guideWriter로 상위 rich 모드 저장과 연결. PUT /api/guide-pages/{id}. app/public/guide-pages/[token]/page.tsx 확인. HTML 모드는 유지|
|3. 인스타 담당|app/services/instagram-management/documents/[documentId]/page.tsx, admin, 자료 제목 고정, 초기 미리보기|adminWriter로 POST /api/instagram-management, save-document. 게이트 앞뒤, PDF와 app/article/[slug]/page.tsx 확인|
|4. 외부 작성자|app/write/[accessToken]/[documentId]/page.tsx, external, 고정 제목, PDF|현재 서버는 POST /api/write/{accessToken}에서 start-material과 position으로 자료를 확보한다. externalWriter는 반환 ID에 PATCH로 본문을 저장한다. 신규 이동은 최신 저장 성공 후에만 수행한다. 같은 공개 아티클과 만료 권한 확인|
|5. 계약 담당|components/contracts/instructor-contract-template-manager.tsx의 동적 CourseDocumentEditor, contract, 제목 없음, 60초 주기, 변경 없이 수동 저장|contractWriter를 상위 saveTemplate에 연결한다. /api/contracts/templates와 개별 템플릿 경로, components/contracts/instructor-contract-document.tsx의 미리보기 대조|

## 연결과 복구

- 전환 직전에 `rg 'CourseDocumentEditor|course-documents/document-editor' src`로 호출자를 다시 조사한다. 각 호스트에서 편집 창을 열 때 한 편집기만 선택한다. 문서 키를 바꿀 때는 이전 세션의 canExit 결과를 존중한다.
- 호스트는 초기값, 저장 함수, 업로드 함수, 읽기 전용 렌더러와 필요한 경우 PDF 권한을 전달한다. 별도 설정 변경은 controls.changed(), 외부 저장은 controls.save(), 성공 이후 이동은 onSaved를 사용한다. 예열과 안내 페이지의 상위 버전 검사는 유지한다.
- 블록 손실, 권한 변경, 최신 입력 누락, 잘못된 공개가 확인되면 전환을 중단한다. 해당 호스트의 다음 진입을 구형으로 돌리고 기존 창은 유지한다. 일괄 재저장이나 자동 게시를 하지 않는다.

## 검증 범위

2026-12-21 로컬 운영 빌드에서 Chrome을 사용했다. 첨부한 브라우저 시나리오는 `node scripts/verify-shared-calendar.mjs --tiptap-only`로 실행한다. 테스트용 로그인과 DB만 기존 로컬 검증 스크립트에서 제공한다. Playwright Core와 설치된 Chrome을 사용할 경우 `--playwright-module`과 `--browser-executable`에 각각 해당 절대 경로를 넘긴다.

|측정|결과|
|---|---|
|빈 편집기 진입 / 500문단 재열기|1,354ms / 999ms. 서로 다른 문서이므로 캐시 효과 비교에는 사용하지 않는다.|
|500문단 끝에 한글 200회 자동 삽입|최종 단독 실행 p95 34.3ms. 앞선 빌드의 다른 테스트 동시 실행에서는 132ms도 관측했다.|
|사진 20장 삽입과 문서 교체 10회|임시 주소 200개 전부 해제. 매회 가비지 컬렉션 후 JS 힙은 9.8 → 10.6MiB로 늘어 장기 사용은 추가 관찰한다.|
|Chrome 동작|서식, 콜아웃, 버튼, 미리보기, 위험한 HTML 제거, 사진 주석, 저장 후 재열기, 360px 화면 폭, Tab, 표 행 추가와 실행 취소·다시 실행 통과|

- `src/lib/course-documents/editor-v2.test.ts`에서 구형 9종, 서버 유효성, 기존 변환기로 재열기, 게이트, 입력 제한, 저장 경합, 중첩 이미지 재시도, 요청 계약과 의존성 경계를 검사한다.
- 운영 빌드를 로컬 Chrome에서 실행한다. 500문단 끝에 한글을 200번 삽입하고 다음 requestAnimationFrame까지 측정한다. 이는 실제 한글 조합 시험과 구분한다.
- 전환 전에는 기존 편집기 대비 전송량과 메모리 비교, Windows 웨일·Chrome의 실제 조합, 모바일 Safari·Chrome 가상 키보드, 운영 권한별 PDF와 안내 사진 교체, 공개본 비교 및 구형 편집기 화면 재개방을 별도로 검수한다. 현재 단계는 펴낸 글과 저장 API를 바꾸지 않는 독립 검증 단계다.
