<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## UI copy rules

- 모든 화면에서 수량(인원·건수·횟수 등)과 원화 금액은 입력 중에도 정수부를 세 자리 쉼표로 구분하고, 표·요약·미리보기에도 같은 형식으로 표시한다. 새 입력란은 `GroupedNumberInput` 또는 같은 동작을 제공하는 기존 입력기를 사용한다. 계산·저장·API에는 쉼표 없는 값을 사용하며 전화번호·식별자·연도에는 적용하지 않는다.

- Unless the user explicitly requests another order, every course list and course selection dropdown must use the shared `sortByNearestWebinar` policy: upcoming webinars first from the nearest date, followed by past webinars from the most recent date, with missing/invalid dates last. Use the Asia/Seoul calendar date. Apply this within status groups and preserve the order while filtering/searching; do not replace it with creation/update time or descending webinar date.

- Unless the user explicitly requests otherwise, course selection dropdowns must exclude courses with status `on_hold` (보류), `completed` (완료), or `canceled` (취소). Use the shared course-status selection policy. Preserve existing saved course associations and their display; filtering choices must not erase historical data.

- Exception: the cash ledger entry form must list all course statuses, including on-hold, completed, and canceled courses, with labels `(상태)강사명-강의명-기수`.

- Page and section titles must stand on their own. Do not add explanatory subtitles, eyebrow labels, or descriptive badges directly above or below a title.
- Put necessary guidance only where users act on it, such as field help, validation, empty states, or error messages.
- In list and table views, when an item title already links to its detail screen, do not add a separate management/action column or open button for the same navigation.

## 작업 결과 알림 공통 규칙

- 페이지 정보를 저장·수정·삭제·등록·가져오기 등으로 업데이트한 결과는 반드시 `src/components/ui/toast.tsx`의 공통 Toast를 사용한다. 새 상단 성공 배너, 인라인 성공 문구, `window.alert`, 화면별 Toast 구현을 만들지 않는다.
- 이벤트 핸들러에서 서버 성공을 확인한 뒤 `toast("저장했습니다.")`를 호출한다. 실패는 `toast(message, { tone: "error" })`, 안내는 `{ tone: "info" }`를 사용한다. 화면 이동이나 팝업 닫기 전에 호출한다. 렌더링 중에는 호출하지 않는다.
- 기존 상태 기반 알림은 `<ToastNotice message={notice} onDismiss={() => setNotice("")} />`로 연결한다. 동일한 문구의 연속 이벤트는 `eventKey`를 변경하거나 이벤트 핸들러에서 `toast()`를 직접 호출한다.
- `ToastProvider`는 루트 레이아웃에 한 번만 둔다. 토스트는 하단 중앙, 성공·안내 4초/오류 8초 자동 닫힘, 수동 닫기, 포커스·마우스 진입 시 일시정지, 스크린리더 알림을 공통으로 제공한다. 페이지별 위치·타이머·Portal을 추가하지 않는다.
- 입력 필드 검증, 최초 조회 실패와 재시도, 진행 상태, 삭제 확인 대화상자, 지속적으로 확인해야 하는 업무 데이터는 해당 위치에 유지한다. 저장·삭제 결과 알림과 혼동하지 않는다.

## Short-link type registry

- BZUP Link API 2.2.0에서 유형이 있는 링크는 무료단톡방1의 `free_chat` 하나다. 유형의 기준은 서버의 `GET /api/v1/short-link-types`이며, 서버 전용 `src/lib/short-links/client.ts`의 `listShortLinkTypes()`로 조회한다. 숫자 `type`은 폐기됐다. 유형 추가 요청은 서버 목록과 `src/lib/short-links/types.ts`의 화면 연결 목록부터 확인한다. 기존 key의 용도를 안내하고, 새 유형 지원 여부는 BZUP Link 운영자에게 확인한다. [공식 API 안내](https://bizup.im/docs/api)
- 링크 관리 표의 발급 대상은 `ISSUABLE_COURSE_LINKS`에서 관리한다. 무료단톡방1은 `POST /api/v1/short-links`로 발급한다. 기본 랜딩·결제페이지·사후 세일즈·구글 전용 랜딩·결제 안내·무료단톡방2·소통방은 각자 기존 입력 필드에 연결하고 `POST /api/v1/links`에 강의 UUID와 목적지 주소, 이름, 멱등키를 보내 일반 링크를 발급한다. 구형 브라우저가 보낸 `landing`·`payment`·`aftersales`는 내부에서 해당 행을 식별하는 데만 쓴다. 유튜브 라이브에는 발급 버튼을 표시하지 않는다.
- 사후 세일즈 공개 시 강의 `free_gift_link`에 원본 주소를 저장한다. 결제 안내 발급에는 공개 중인 결제 안내 페이지 주소를 사용한다.
- 화면은 공통 `src/lib/short-links/browser.ts`의 `issueCourseShortLink()`를 사용한다. 외부 API 인증·유형 조회·발급·오류 변환은 서버 전용 `createShortLink()`에서 관리한다. 무료단톡방1은 동일 강의·유형의 기존 주소를 반환하는 `409 LINK_TYPE_EXISTS`를 재사용한다. 일반 링크의 `409 DUPLICATE_DESTINATION`은 사용자에게 확인하고 추가 발급 동의 시에만 확인 토큰을 전송한다.

## Deployment workflow

For every implementation or fix requested by the user, complete the Git-backed production workflow below as part of the task. A separate deployment request is optional. Honor explicit requests for a preview, local-only work, or a deployment hold.

1. Review the deployment-scope changes and run the relevant tests, migration checks, and production build.
2. Apply and verify any pending Supabase migrations before releasing application code that depends on them.
3. Commit all user-approved, deployment-scope changes and push the current `main` branch to `origin/main`. Never overwrite or discard unrelated user changes.
4. Use the Vercel Git integration as the primary production deployment path. Do not create a separate CLI production deployment when the Git-triggered deployment is working.
5. Wait for the pushed commit's Vercel deployment to reach a terminal state, confirm the production alias points to it, verify an HTTP response, and inspect recent error logs.
6. Report the Git commit, migration result, production URL, deployment status, and any remaining test or monitoring warnings.
