# 짧은 주소 발급 API 키

## 키 설정

- 관리자 설정(`/admin`)의 **짧은 주소 발급 API 키**에서 등록·교체한다.
- 관리자 설정 페이지와 동일하게 최고관리자 이메일 또는 `workspace_members.role = super_admin`인 계정만 조회·저장할 수 있다.
- `GET /api/admin/short-url-key`는 `configured`, `updatedAt`만 반환한다. 원문과 암호문은 반환하지 않는다.
- `PUT /api/admin/short-url-key`에 `{ "apiKey": "..." }`를 전달한다. 빈 값은 거부하고, 성공 시 입력을 지우며 공통 Toast로 알린다.
- 기존 비공개 `admin-settings` Storage 버킷의 `short-url-api-key.json`에 AES-256-GCM 암호문을 저장한다. 브라우저에는 해당 버킷 접근 권한이 없다. 스키마 마이그레이션은 필요하지 않다.
- 암호화 키는 기존 서버 전용 `SUPABASE_SERVICE_ROLE_KEY`로부터 용도를 구분하여 파생한다. 서버 키를 교체하면 이 API 키도 다시 등록해야 한다.
- 서버는 환경변수 `BZUP_API_KEY`를 우선 사용하고, 값이 없으면 `loadShortUrlApiKey()`로 저장된 키를 읽는다. 일반 링크를 발급하려면 키에 `links:create` 권한이 필요하다. 키와 요청 본문은 로그에 기록하지 않는다.

## 강의 링크 관리에서 발급

화면은 `issueCourseShortLink()`에 강의 UUID, 링크 필드, 원본 주소와 요청 식별자를 전달한다. 내부 경로 `POST /api/course-operations/{courseId}/short-links`가 로그인과 워크스페이스 소속 강의를 확인하고, 서버 전용 `createShortLink()`가 BZUP Link API를 호출한다. 발급 가능한 행은 `src/lib/short-links/types.ts`의 `ISSUABLE_COURSE_LINKS`에서 확인한다.

| 링크 관리 행 | BZUP Link 발급 방식 | 저장 시점 |
| --- | --- | --- |
| 무료단톡방1 | `POST /api/v1/short-links`에 `type_key: "free_chat"`과 단톡방 주소를 전송 | 발급 또는 기존 주소 조회 직후 강의에 저장 |
| 기본 랜딩, 결제페이지, 사후 세일즈, 구글 전용 랜딩, 결제 안내, 무료단톡방2, 소통방 | `POST /api/v1/links`에 강의 UUID, 이름과 목적지 주소를 전송 | 해당 행에 주소가 채워지면 **강의 저장** |
| 다시보기 안내문 | `GET /api/v1/courses?status=active`에서 강의 UUID의 연결을 확인한 후, 공개 중인 안내문 주소로 일반 링크 발급 | 주소를 발급하거나 기존 주소를 선택한 뒤 **강의 저장** |

- 무료단톡방1은 저장된 정식 단톡방 주소를 사용한다. 서버는 `GET /api/v1/short-link-types`로 `free_chat`의 전환 슬롯을 확인하고 `chat`을 채운다. 같은 강의에 이미 발급된 경우 `409 LINK_TYPE_EXISTS`의 `error.details.short_url`을 사용한다. 비활성 유형도 기존 링크를 반환할 수 있다.
- 일반 링크는 진행 중인 강의의 UUID와 `Idempotency-Key`가 필요하다. 새 주소는 응답의 `data.short_url`에 있다.
- 목적지가 중복되면 확인 창에 공급자가 반환한 최근 짧은 주소를 최대 5개까지 표시한다. API 키에 `links:read` 권한이 있어야 후보를 볼 수 있다. 활성 주소를 선택하면 해당 행에 입력되며 **강의 저장**으로 반영한다.
- **새로 발급**을 선택하면 공급자가 발급한 10분 유효 `review_token`과 `duplicate_decision: "create_new"`를 전송한다. 공급자가 `DUPLICATE_REVIEW_CHANGED`로 응답하면 갱신된 후보에서 다시 선택한다.
- 네트워크 오류로 같은 요청을 재시도할 때는 같은 멱등키를 사용한다. 중복 목적지를 확인한 뒤 추가로 발급하는 요청에는 새 멱등키를 사용한다.
- 저장된 짧은 주소는 계속 복사하거나 열 수 있다. 이미 주소가 있는 행은 발급 버튼이 비활성화된다.

공급자 요청 필드와 오류 코드는 BZUP Link API 2.2.0을 따른다. [API 안내](https://bizup.im/docs/api) · [OpenAPI 명세](https://bizup.im/openapi.yaml)

## 사후 세일즈 자동 연결

- 공개 시 원본 주소가 강의의 `free_gift_link`에 저장된다. 결제 안내 원본은 같은 공개 주소에 `view=payment`를 지정한다.
- 사후 세일즈와 결제 안내의 짧은 주소는 해당 행에서 발급하거나 직접 입력해 저장한다. 결제 안내 발급에는 공개 중인 안내 페이지의 주소를 사용한다. 링크 관리의 복사 문구는 저장된 짧은 주소를 우선 사용하고, 값이 비어 있으면 원본 주소를 사용한다.
