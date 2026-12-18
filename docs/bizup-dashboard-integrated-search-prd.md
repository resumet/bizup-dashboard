# PRD: bizup-dashboard 통합검색

## 현재 검색 대상에서 제외한 자료

2026년 12월 18일 운영 범위를 변경했다. 근태·휴가, 공용 안내 문서·안내 페이지, 인스타그램 대행용 강의 문서, 강의별 안내문 바로가기, 웨비나 문자·알림톡·단톡방 예열 메시지, 계약서, 메시지 발송 템플릿, 업무일지, 비품신청, 입출금 장부, 내부·외부 광고성과를 통합검색에서 제외한다. 이 범위는 아래의 이전 구현 및 시험 기록에 우선한다.

홈·상단 메뉴와 강의 하위 메뉴, 키워드·의미 검색과 재색인에 같은 범위를 적용한다. 팀 일정, 업무 메모, 공통문구 제작, 출장보고서, 웨비나 정보·결과 및 강의 운영 데이터는 계속 검색한다. 원본 업무 화면에서는 기존 기능을 사용할 수 있다.

작성일: 2026-12-18
버전: 1.1 (개인정보 처리·권한·청크 색인 보완)
대상 제품: bizup-dashboard (https://bizup-dashboard.vercel.app/)
참고 문서: Sentence Transformers Semantic Search
https://www.sbert.net/examples/sentence_transformer/applications/semantic-search/README.html

---

## 구현 착수 순서

1. 기존 Supabase에서 정확 검색을 먼저 구현한다. 상단 통합검색과 대시보드 홈 검색에 같은 결과를 제공하고, 원본의 열람 권한을 검색 시점에도 적용한다.
2. 첫 검증 사례는 `말쌤 미팅`과 `말쌤미팅`, 강사명과 강의명을 조합한 `김해준 숏폼대행`, 부분 입력인 `조은정 무료단톡방`이다.
3. 의미 검색은 후속 단계다. 임베딩 비용을 부담할 OpenAI API 프로젝트와 예산은 그 단계에서 결정한다. 정확 검색 개발과 테스트에는 외부 임베딩 API 키가 필요하지 않다.

## 1. 배경과 목표

bizup-dashboard 안의 정보가 일정·강의·수강생·문서·강사 등으로 흩어져 있어
찾으려면 각 메뉴를 따로 열어야 한다.
한 검색창에서 내부 정보 전체를 찾고, 키워드가 정확히 일치하지 않아도
의미가 비슷한 결과를 보여주는 통합검색을 구현한다.

### 성공 기준
- 검색창 하나에서 아래 2장의 모든 대상이 검색된다.
- 이름·날짜·전화번호 같은 정확 검색과, 설명·메모 기반 의미 검색이 모두 동작한다.
- 검색 응답 1초 이내 (일반적인 데이터 규모 기준).
- 로그인한 내부 사용자만 검색할 수 있고, 권한 없는 데이터는 결과에 나오지 않는다.

## 2. 검색 대상 (전부 포함)

- 일정 (팀일정: 제목, 장소, 메모, 참여자, 날짜)
- 강의 (강의명, 강사, 설명, 가격, 일정)
- 수강생 (이름, 연락처, 이메일 등 개인정보 포함)
- 전체 문서 (제목, 본문)
- 강사정보 (이름, 프로필, 담당 강의, 연락처)
- 강의정보 (커리큘럼, 운영 정보 등)
- 강의링크 (웨비나·강의 접속 링크, 신청 링크 등)
- 그 외 대시보드 내부 정보 전부

개인정보도 색인에 포함해 이름·연락처·이메일로 찾을 수 있게 한다.
단, 색인을 두 층으로 나눈다.

- **내부 키워드 색인**: 이름·전화번호·이메일 등 개인정보를 포함한다.
  Supabase 내부에서만 검색하고 외부로 보내지 않는다.
- **임베딩 텍스트**: 전화번호·이메일·계좌번호·비공개 접속 링크 같은
  직접 식별정보를 제거하거나 마스킹한 뒤 임베딩 API로 보낸다.
  이름으로 찾는 검색은 키워드 색인이 담당하므로 의미 검색 품질에 영향이 작다.

검색 결과 노출은 로그인 여부만이 아니라 원본 데이터의 권한 범위로 제한한다.
권한 규칙이 정해지지 않은 종류는 기본값으로 숨기고, 규칙을 정한 뒤 연다.

## 3. 방식

### 3.1 하이브리드 검색
- 키워드 검색: 정확 일치가 중요한 이름·날짜·전화번호·금액.
  한국어 부분 일치와 전화번호 뒷자리 검색을 위해 `pg_trgm` 기반
  부분 문자열 검색을 기본으로 한다. 전화번호는 숫자만 남긴 값,
  이메일은 소문자 값을 함께 색인해 하이픈·대소문자 차이와 무관하게 찾는다.
- 의미 검색: 문서와 검색어를 임베딩 벡터로 바꾸고 코사인 유사도로 가까운 순서.
  검색어는 짧고 문서는 길므로 비대칭 검색에 가깝다.
- 두 결과를 병합해 하나의 순위로 정렬한다. 가중치는 조정 가능하게 상수로 분리.

### 3.2 임베딩
- 임베딩 API 사용 (자체 모델 서버 운영 안 함).
- 권장 모델: OpenAI text-embedding-3-small (1536차원, 100만 토큰당 $0.02 수준).
- 문서 임베딩은 저장 시점에 생성해 DB에 보관하고, 검색어만 실시간 임베딩한다.
- 검색어가 전화번호·이메일 형태이면 임베딩 API를 호출하지 않고
  키워드 검색만 한다. 그 외 검색어에서도 감지된 개인정보는 마스킹 후 보낸다.
- 모델을 바꾸면 전체 재색인이 필요하므로 모델명·차원을 설정값으로 분리하고,
  각 행에 사용한 모델명을 기록해 재색인 대상을 구분한다.
- API 키는 환경변수(예: OPENAI_API_KEY)로만 관리하고 코드·문서에 하드코딩하지 않는다.

### 3.3 저장소
- Supabase pgvector 사용. 별도 검색 서버(Elasticsearch 등)는 두지 않는다.
- 데이터가 100만 건을 넘으면 ANN 인덱스 튜닝 또는 전용 엔진 도입을 재검토한다.

## 4. 데이터 모델

```sql
create extension if not exists vector;
create extension if not exists pg_trgm;

create table search_index (
  id uuid primary key default gen_random_uuid(),
  source_type text not null,   -- schedule | course | student | document | teacher | course_info | link
  source_id text not null,     -- 원본 레코드 id
  chunk_index int not null default 0,
  title text not null,
  keyword_text text,           -- 내부 전용 합본 (개인정보 포함, 외부 전송 금지)
  snippet text,                -- 결과 카드용 마스킹된 한 줄 요약
  url text,                    -- 대시보드 내부 이동 경로만. 비공개 외부 링크 원문 금지
  meta jsonb,                  -- 결과 카드 표시용 (날짜, 금액, 상태 등). 개인정보 원문 금지
  allowed_roles text[] not null default '{}',  -- 비어 있으면 아무에게도 노출하지 않음
  embedding vector(1536),
  embedding_model text,
  content_hash text,           -- 내용이 같으면 재임베딩 생략
  embedding_status text not null default 'pending',  -- pending | done | failed
  updated_at timestamptz default now(),
  unique (source_type, source_id, chunk_index)
);

create index on search_index using hnsw (embedding vector_cosine_ops);
create index on search_index (source_type);
create index on search_index using gin (title gin_trgm_ops);
create index on search_index using gin (keyword_text gin_trgm_ops);
```

검색 함수:

```sql
create or replace function match_search(
  query_embedding vector(1536),
  match_count int default 20,
  filter_types text[] default null
)
returns table (
  id uuid, source_type text, source_id text, title text,
  url text, meta jsonb, similarity float
)
language sql stable security invoker set search_path = public as $$
  select id, source_type, source_id, title, url, meta,
         1 - (embedding <=> query_embedding) as similarity
  from search_index
  where filter_types is null or source_type = any(filter_types)
  order by embedding <=> query_embedding
  limit match_count;
$$;
```

권한:
- search_index 테이블에 RLS를 켠다. select는 사용자의 역할이
  `allowed_roles`와 겹칠 때만 허용하고, 쓰기는 서버(service role)만 한다.
- `match_search`는 `security invoker`로 만들어 RLS를 우회하지 않게 하고,
  anon 역할의 실행 권한은 회수한다.
- 기존 대시보드의 역할 체계를 먼저 확인해 종류별 `allowed_roles`를 채운다.
  원본 화면에서 볼 수 없는 데이터는 검색에서도 보이면 안 된다.

## 5. 색인 파이프라인

### 5.1 초기 색인
- 기존 일정·강의·수강생·문서·강사·강의정보·링크를 전부 읽어
  내부 키워드 텍스트와 마스킹된 임베딩 텍스트를 따로 만들고 적재한다.
- 긴 문서는 청크로 나눠 청크 단위로 색인하고, 결과에서는 원본 문서로 연결한다.
  청크가 줄면 남는 옛 청크 행을 삭제한다.
- 재실행 가능해야 한다 (unique 제약 기준 upsert).
  `content_hash`가 같으면 임베딩 API를 다시 호출하지 않는다.

### 5.2 증분 갱신
- 원본 생성/수정 시 해당 레코드의 search_index 행을 upsert하고 임베딩을 재생성한다.
- 원본 삭제 시 search_index 행도 삭제한다.
- 임베딩 생성 실패 시 검색 자체가 깨지지 않게, 실패 건은
  `embedding_status='failed'`로 기록하고 지수 백오프로 재시도한다.
  (키워드 검색으로는 찾을 수 있어야 한다.)
- 하루 한 번 원본과 색인의 건수·해시를 대조해 누락·잔존 행을 정리한다.

### 5.3 색인 텍스트 구성 예시
- 일정: "제목 / 날짜 시간 / 장소 / 참여자 / 메모"
- 강의: "강의명 / 강사 / 설명 / 가격 / 일정"
- 수강생: 키워드 "이름 / 연락처(숫자만) / 이메일(소문자) / 수강 강의 / 상태",
  임베딩 "수강 강의 / 상태 / 상담 메모(식별정보 마스킹)"
- 강사: 키워드 "이름 / 연락처 / 담당 강의",
  임베딩 "프로필 / 담당 강의(연락처 제외)"
- 링크: "링크 이름 / 연결 강의 / 용도"까지만 색인한다.
  비공개 접속 URL 원문은 색인·meta·응답에 넣지 않고,
  클릭 시 권한 확인 후 원본 레코드에서 가져온다.

## 6. 검색 API

`POST /api/search` — 본문 `{ "q": "검색어", "types": ["schedule","course"], "limit": 20 }`
검색어에 개인정보가 들어갈 수 있어 URL 쿼리 대신 본문으로 받고,
검색어 원문은 로그에 남기지 않는다.

처리 순서:
1. 로그인·권한 확인. 비로그인은 401.
2. 키워드 검색 실행 (title, keyword_text 대상).
3. 검색어 임베딩 생성 후 match_search 호출.
4. 두 결과를 source_type+source_id 기준으로 중복 제거하고 점수 병합·정렬.
5. 종류별 그룹으로 묶어 반환.

응답 예시:
```json
{
  "query": "말쌤 일정",
  "results": [
    {
      "source_type": "schedule",
      "source_id": "...",
      "title": "말쌤미팅",
      "url": "/calendar?event=...",
      "meta": { "date": "2026-12-23 17:00" },
      "score": 0.82
    }
  ]
}
```

예외 처리:
- 빈 검색어: 빈 결과 반환.
- 임베딩 API 장애: 키워드 검색 결과만 반환하고 응답에 degraded 표시.
- 개인정보가 포함된 결과는 권한 확인을 통과한 경우에만 반환.
  응답에는 keyword_text를 넣지 않고, 연락처·이메일은 역할에 따라 마스킹한다.
- 검색어 길이 상한과 사용자별 호출 제한을 둔다.

## 7. UI 요구사항

- 대시보드 상단에 검색창 배치. Cmd/Ctrl+K 단축키로 커맨드 팔레트 열기.
- 입력 디바운스 300ms, 로딩 상태 표시.
- 결과는 종류별 그룹(일정/강의/수강생/문서/강사/링크)으로 표시.
- 각 결과 카드: 종류 아이콘, 제목, 핵심 정보 한 줄(날짜·금액·상태 등), 클릭 시 해당 화면 이동.
- 종류 필터 탭 (전체/일정/강의/수강생/문서/강사/링크).
- 결과 없음 상태, 최근 검색어 표시.
- 모바일에서도 검색창과 결과가 깨지지 않게 반응형 처리.

## 8. 구현 단계

1. DB: pgvector 확장, search_index 테이블, match_search 함수, RLS 정책.
2. 색인: 초기 색인 스크립트 + 증분 갱신 연결.
3. API: /api/search 하이브리드 병합.
4. UI: 검색창·커맨드 팔레트·결과 그룹·필터.
5. 검증: 실제 데이터로 정확 검색/의미 검색 케이스 점검, 가중치 조정.

## 9. 검증 케이스 (예시)

- "말쌤" → 말쌤미팅 일정, 말쌤 강사정보가 상위에 온다.
- 수강생 이름 일부 → 해당 수강생이 나온다.
- 전화번호 뒷자리 → 해당 수강생/강사가 나온다.
- "환불 많은 강의" → 의미상 관련 강의가 나온다.
- "웨비나 링크" → 강의링크 결과가 나온다.
- 비로그인 상태 검색 → 차단된다.
- 수강생 정보를 볼 권한이 없는 역할 → 수강생·비공개 링크 결과가 나오지 않는다.
- 전화번호로 검색 → 임베딩 API가 호출되지 않는다 (목(mock)으로 확인).
- 긴 문서의 뒷부분 문구로 검색 → 해당 문서가 나온다 (청크 색인 확인).
- 원본 수정 후 검색 → 바뀐 내용이 반영된다. 삭제 후 → 결과에서 사라진다.
- 검색 응답과 색인 테이블에 비공개 접속 URL 원문이 없다.

## 10. 제외 범위

- 외부 공개 검색 (bizupclass.com 사이트 검색은 별도)
- 자체 임베딩 모델 서버 운영
- 검색 결과 기반 추천·개인화

## 11. 미결정 사항 (구현 전 확인)

- 대시보드 코드 저장소와 Supabase 프로젝트 접근 방법
- 기존 역할 체계와 종류별 allowed_roles 매핑
- 임베딩 API 키 발급 주체와 환경변수 등록
- 결과 순위 가중치 초기값 (키워드 vs 의미)
- 문서 청크 크기 기준
