# 이메일 육성 운영 절차

강의 운영 메뉴의 이메일 육성에서 워크스페이스 관리자만 접근한다. 무료 신청자 명단이 대시보드에 저장된 시점을 기준으로 작업이 시작된다. 자동 발송 탭에서 무료 신청자 명단 자동 갱신을 켜면 운영 Cron이 기존 시스템노바 연결을 통해 기본·구글 랜딩 신청자를 합쳐 갱신한다. 강의에 활성화된 자동 단계가 있어야 한다. 매분 최근 확인이 오래된 강의부터 최대 12개를 조회하며 한 번에 4개까지 처리한다. 연결한 관리자가 권한을 잃거나 조회가 실패하면 화면에 오류가 표시된다. 원본을 확인하고 필요하면 자동 발송을 일시정지한다. 갱신을 끄면 기존 명단을 사용한다.

## 활성화 전

1. Supabase에 20261223093000_email_nurturing.sql을 적용하고 service_role만 전용 테이블과 RPC를 사용할 수 있는지 확인한다. 기존 신청자와 주문 원본은 읽기만 한다. 이미지 저장에는 기존 공개 버킷 course-document-images 아래 email/ 경로를 사용한다. 확정 전에는 실제 고객 정보를 이미지에 포함하지 않는다.
2. 서울 리전에서 bizupclass.com 도메인을 SES에 등록한다. [AWS 도메인 인증 절차](https://docs.aws.amazon.com/ses/latest/dg/creating-identities.html)에 따라 해당 계정이 발급한 Easy DKIM 레코드를 게시한다. 사용자 지정 MAIL FROM 하위 도메인을 사용하는 경우 SES가 제시한 MX와 SPF 값을 해당 하위 도메인에 적용한다. 기존 Google 수신용 MX는 유지한다. 운영 중인 발신 서비스를 파악하고 SPF 중복 없이 정리한 뒤 DMARC 정렬과 보고서를 확인한다. 2026-12-23 로컬 DNS 조회에서는 루트 MX가 smtp.google.com이고 루트 SPF 및 _dmarc TXT는 확인되지 않았다. 실제 회신함 bizupclass@bizupclass.com 수신 확인과 SES 운영 승인도 필요하다.
3. SES 구성 세트 bizup-email에 Send, Delivery, Bounce, Complaint, Reject, Rendering Failure 이벤트를 설정한다. [SES EventBridge 형식](https://docs.aws.amazon.com/ses/latest/dg/monitoring-eventbridge.html)을 그대로 사용한다. 기본 이벤트 버스에서 source가 aws.ses이고 detail.mail.tags.ses:configuration-set에 bizup-email이 있는 이벤트만 API Destination으로 전달한다. POST https://bizup-dashboard.vercel.app/api/email-public/ses 에 변환 없이 원문을 전송한다. API key 연결의 x-bizup-event-key 헤더에는 EMAIL_EVENT_SECRET과 같은 임의의 긴 비밀값을 저장한다. 재시도 실패에 대한 EventBridge 경보를 설정한다. 열람·클릭은 앱에서 측정하므로 SES 링크 재작성은 끈다.
4. Vercel 서버 환경에 아래 값을 설정한다. IAM 권한은 해당 발신 주소의 ses:SendEmail 및 한도 조회용 ses:GetAccount만 허용한다. 비밀값은 Git과 브라우저에 넣지 않는다. Vercel에서 예약 환경변수와 충돌할 경우 AWS 키 이름을 확인한 후 전용 키로 매핑한다.

```dotenv
AWS_REGION=ap-northeast-2
AWS_ACCESS_KEY_ID=
AWS_SECRET_ACCESS_KEY=
SES_FROM_EMAIL=bizupclass@bizupclass.com
SES_CONFIGURATION_SET=bizup-email
EMAIL_PUBLIC_ORIGIN=https://bizup-dashboard.vercel.app
EMAIL_EVENT_SECRET=
EMAIL_SENDER_CONTACT=
EMAIL_PER_SECOND=1
EMAIL_LIVE=false
CRON_SECRET=
```

EMAIL_EVENT_SECRET은 최소 32자다. EMAIL_SENDER_CONTACT에 실제 사업자 주소와 문의 연락처를 넣는다. CRON_SECRET은 기존 프로젝트 값을 유지한다. EMAIL_PER_SECOND는 SES 승인량 이하로 조정한다. 1회 최대 50건이며 계정 잔여량과 발송 속도에 따라 배치 크기를 제한한다.

## 검증과 운영

- `node scripts/check-email-readiness.mjs`로 공개 DNS를 확인한다. 발신 도메인과 구성 세트에 읽기 권한이 있는 운영자 환경에서 `node scripts/check-email-readiness.mjs --ses`를 실행하면 서울 리전의 발송 승인, 발송 한도, DKIM 및 EventBridge 대상도 확인한다. 이 점검에는 ses:GetAccount, ses:GetEmailIdentity, ses:GetConfigurationSetEventDestinations가 필요하다. 점검 자체는 이메일을 발송하지 않으며 미확인 항목이 있으면 종료 코드 1을 반환한다. EventBridge에서 대시보드로 실제 이벤트가 전달되는지는 별도 검증한다.
- 고객 발송 시 개인화 제목과 텍스트 본문을 보관한다. 발송 이력에서 제목을 펼치면 해당 강의에 대한 관리자 권한을 다시 확인한 뒤 발송 당시의 본문을 불러온다. 수신거부 주소와 추적 주소는 가리고 원래 목적지를 표시한다. 콘텐츠별 필터는 발송 당시의 제목과 콘텐츠 ID를 사용한다.

- EMAIL_LIVE가 꺼져 있어도 실제 SES 설정을 마치면 로그인한 관리자의 확인된 주소로 테스트할 수 있다. 실제 발송 전 승인을 받는다. 테스트 메일은 고객 집계에 포함하지 않는다. 승인된 내부 수신자만 있는 검증 강의에서 본문, 발신자, 회신, 이미지, 단톡방, 수신거부, 이메일 원본 헤더를 확인한다.
- 신청자 화면에서 신청과 동시에 광고 수신에 동의한 근거가 있을 때만 수집 경로와 문구 버전을 기입한다. 이메일 목록을 비우면 현재 명단 중 동의 미확인 주소 전체에 적용된다. 동의 시각은 신청 시각을 사용한다. 동의 시점이 다른 자료에는 사용하지 않는다. 전원 동의 가정은 발송 전 모의 계산에서만 사용한다. 하드 바운스, 스팸 신고, 수신거부는 강의를 넘어 차단한다.
- 처음에는 자동 발송이 일시정지되어 있다. 무료 단톡방과 신청 정보 확인 주소를 저장하고, 콘텐츠를 임시 저장한 후 PC·모바일·HTML로 미리 본다. 웨비나 일정은 기존 강의 화면에서 변경한다. 신청 완료는 고정 안내문만 허용한다. 광고 단계는 기본 오전 10시에서 변경 가능하다. 테스트 후 운영 승인과 함께 EMAIL_LIVE=true로 배포한 다음 각 단계를 확인하고 활성화한다. 이미 활성화한 캠페인은 초안 수정만으로 바뀌지 않는다.
- Cron이 매분 예정 작업을 확인한다. 신청 완료는 활성화 이후 신청자가 명단에 들어오면 다른 대기 건보다 우선 처리한다. D-Day 예약은 한국 시간 기준이며 최초 실행 유예는 30분이다. 명단을 갱신해도 이미 대기 중인 발송과 한도 초과 재시도의 진행 상태는 유지된다. 명단에서 제외된 주소는 발송을 차단한다. 일시정지는 수동 예약에 영향이 없다. 수동 예약은 예약 시각까지 신청·동의한 사람을 대상으로 한다. 웨비나 시작 이후에는 신규 발송을 중지한다.
- 발송 이력에서 SES 수락과 수신 서버 전달을 구분한다. 명시적 한도 초과만 최대 세 번 재시도한다. 발송 중 10분이 지나면 수락 여부 미확인으로 전환한다. SES 이벤트의 job 태그와 메시지 ID로 대조한다. 늦게 도착한 Send 또는 Delivery 이벤트는 기존 작업에 연결된다. 이벤트가 누락되면 원본 이벤트를 EventBridge에서 재전달하고 수락 여부 확인 전 새 캠페인을 만들지 않는다.
- 오픈 픽셀과 리디렉션은 보안 검사에 의해 기록될 수 있다. ERP는 기존 강의 주문내역 가져오기로 갱신한다. 주문의 record_key로 중복을 제거하고 현재 금액을 순매출로 사용한다. 기존 원본에 공통 ID가 없어 정규화 이메일, 전화번호 순으로 비교한다. 후보가 여러 명이거나 서로 충돌하면 미매칭이다. 결제일만 알면 한국 시간 0시를 기준으로 당일의 불확실한 선후 관계를 제외한다. 자체 강의 도메인으로 나가는 링크에 bizup_click_id가 붙는다. 외부 결제 시스템이 해당 값을 보존하여 주문의 ad_media 또는 inflow_type에 bizup_click_id=UUID를 되돌려줘야 직접 추적 결제로 확인된다. 현재 원본에서는 해당 연계가 검증되지 않았다.

## 웰컴 이메일 운영

| 단계 | 수신자 | 발송 기준 |
|---|---|---|
| 즉시 (`welcome`) | 유효한 신청자 | 활성화 이후 신규 신청, 고정된 신청 완료 안내만 사용 |
| 웰컴 (`welcome_nurture`) | 강의별 광고 이메일 수신 동의자 | 활성화 이후의 신청 시각 + 기본 10분 |
| D-15, D-7, D-5, D-3, D-1 | 강의별 광고 이메일 수신 동의자 | 기존 강의별 일정 |
| D-Day 오전 10시, 오후 7시 | 강의별 광고 이메일 수신 동의자 | 한국 시간 기준, 웨비나 시작 전까지만 발송 |

1. 자동 발송에서 **웰컴**을 선택한다. 관리자만 지연 시간을 0~1,440분 사이의 정수로 설정할 수 있다. 0분은 다음 처리 주기에 발송할 수 있다는 뜻이다. 원본의 신청 시각으로 예약하며 명단 동기화, 동의 확인, 일시정지 또는 발송 한도에 따라 늦어질 수 있다.
2. 기존 신청 완료 초안에 다른 내용이 있다면 **기존 신청 안내를 웰컴 초안으로 복사**를 누른다. 가장 최근의 비표준 신청 안내 초안을 먼저 찾고, 없으면 캠페인의 저장본을 사용한다. 원본을 수정하지 않는다. 소개 문구를 편집하고 **임시 저장**을 눌러 새 초안을 만든다. 즉시 단계에서는 **기본 안내를 새 초안으로 불러오기**로 고정 안내를 복원할 수 있다.
3. **단톡방 버튼**은 강의의 무료 단톡방 주소를 사용한다. 이미지는 업로드하거나 `![설명](https://...)` 형식으로 삽입한다. 외부 이미지는 수신자의 메일 앱이 직접 요청하므로 신뢰하는 공개 주소만 사용한다. 유튜브 시각 링크와 MP4 주소는 단독 줄에 입력한다. 메일 앱에서 영상 재생이 지원되지 않으면 대체 링크를 사용한다.
4. AI 연동은 `/api/v1/email-nurturing/docs`의 GET·PATCH 규격을 따른다. `welcome`은 읽기 전용이다. `welcome_nurture`는 step, version, content만 전달한다. 저장 시 최신 버전과 다르면 409로 일괄 취소된다. 관리자 지연 시간, 활성 상태와 승인본은 유지된다. AI는 테스트 발송과 승인에 접근할 수 없다.
5. 관리자가 최신 초안을 열어 PC·모바일에서 확인한다. **테스트 발송**은 실제 관리자 사서함으로 전송되므로 별도 허가 후 진행한다. 내용이나 지연 시간을 바꾸면 저장과 테스트를 다시 해야 한다. **단계 저장 및 활성화**는 운영 발송 승인 후 사용한다. 단계를 끄거나 재승인하면 이전 웰컴 대기 건이 취소되고, 재승인 이후의 신규 신청자부터 새 발송본을 사용한다. 자동 발송 일시정지는 대기 건을 유지한다.
6. 캠페인별 정규화 이메일과 고객 식별자로 중복을 차단한다. 동일 주소가 명단에 중복되면 기존 정책대로 제외한다. 예약과 발송 직전에 동의·차단 상태를 확인한다. 신청 이후에 동의 기록을 등록하면 다음 주기에 다시 검사한다. 웨비나 시작 시각과 같거나 늦은 예약은 보내지 않는다. 기존 발송, 수신거부, 스팸 신고, 하드 바운스 이력은 유지된다.
7. 발송 성과의 **웰컴** 행에서 열람률·클릭률과 반응 이후 결제를 확인한다. 신청 완료와 캠페인 ID가 달라 제목이 같아도 분리 집계된다. 결제 매칭과 중복 귀속 기준은 아래 발송 성과 항목을 따른다.

### 배포와 롤백

- 운영 배포 승인 전에는 로컬에서만 시험한다. 운영 승인 후 기존 `20261223093000_email_nurturing.sql`, `20261224030000_email_setup_api.sql` 적용 이력과 백업을 확인하고 `20261230152601_email_welcome_nurture.sql`을 먼저 적용한다. 해당 변경은 캠페인을 생성하거나 활성화하지 않는다. `email_campaigns.delay_minutes`와 일정 제약, 동의·재승인 트리거, `email_enqueue` 및 `email_begin`을 확인한다.
- 그 뒤 검증한 커밋을 main에 푸시해 Vercel Git 배포를 진행한다. 운영 별칭, 관리자 화면과 에러 로그를 확인한다. Cron, Workflow, 환경변수는 기존 설정을 유지한다. 배포 승인은 발송 활성화 승인을 포함하지 않는다.
- 되돌릴 때는 웰컴 단계만 먼저 끄고 진행 중인 작업의 처리가 끝났는지 확인한다. 이전 앱으로 복귀한 뒤 `scripts/rollback-email-welcome-nurture.sql`을 검토하고 실행한다. 활성·대기·발송 중인 웰컴이 있으면 롤백은 중단된다. 캠페인 기록이 남아 있으면 지연 시간 열도 보존한다. 이력 삭제 없이 다시 도입할 때는 마이그레이션 이력을 확인하고 새 전진 마이그레이션으로 재적용한다.

## 로컬 검증

```powershell
npm.cmd run db:check
node --import tsx --test src/lib/email-nurturing/*.test.ts
node --conditions=react-server --import tsx --test src/lib/email-nurturing/ses.test.ts
$env:EMAIL_LOAD='1'
node scripts/check-email-delivery.mjs
node scripts/check-email-delivery.mjs --welcome
node --import tsx --test src/lib/email-nurturing/database.test.ts
Remove-Item Env:EMAIL_LOAD
$env:CHROME_CHANNEL='chrome'
node scripts/check-email-approval.mjs
node scripts/check-email-setup.mjs
node scripts/check-email-nurturing.mjs
```

PGlite의 부하 테스트는 3천·1만·3만 건의 가상 신청자로 중복 방지와 50건 단위 대기열 처리를 검증한다. check-email-delivery.mjs는 테스트용 DB와 모의 SES로 3천 명의 개인화 본문과 발송 요청을 생성한다. 한도 초과 1건은 재시도하고 응답이 끊긴 1건은 보류한다. 전달 이벤트 중복 수신, 열람 픽셀, 클릭 이동, 수신거부 처리도 확인한다. 실제 SES 발송, 운영 DB 처리량, Vercel 시간 제한 검증은 별도다. 배포 후 인증 없는 Cron 및 이벤트 요청이 차단되고, 운영 Cron에서 Workflow가 기동하며, 승인된 소규모 대상에 대한 SES 이벤트가 정상 반영되는지 확인한다. 이상 시 EMAIL_LIVE를 끄고 재배포한 뒤 기존 실행 상태를 점검한다.

## 발송 성과와 수신자 선택

- 대시보드의 평균 열람률과 클릭률은 수신자별로 발송된 메일을 기준으로 계산한다. 같은 메일에서 여러 번 반응해도 해당 메일은 분자에 한 번만 포함한다. 미발송 대기 건은 분모에서 제외한다.
- 발송 건별 성과는 캠페인, 한국 시간 기준 발송 예정일, 발송 당시 콘텐츠 제목으로 구분한다. 표에는 해당 묶음의 마지막 실제 발송 시각을 표시한다. 콘텐츠를 누르면 총 반응 횟수, 고유 인원, 링크별 클릭과 반응 이후의 순결제가 보인다. 한 결제가 여러 이메일의 반응 이후에 발생했다면 각 발송에서 보일 수 있으므로 매출은 ERP 전체 금액으로 확인한다.
- 신청자 이름을 누르면 받은 메일별 열람과 클릭 횟수가 보인다. 신청자를 직접 선택하거나 발송 상세에서 미열람, 열람 후 미클릭, 클릭 후 미결제 중 하나를 선택해 수동 발송 화면으로 이동한다. 미결제는 현재 저장된 주문에서 순결제 고객으로 확인되지 않은 경우이므로 발송 전 주문 갱신과 미매칭 내역을 확인한다.
- 수동 발송은 승인 시 선택한 이메일만 대상으로 저장한다. 예약 시각의 명단과 동의, 수신거부 상태에 따라 실제 발송 인원은 줄어들 수 있다. 재발송도 임시 저장, 미리보기, 테스트 발송과 최종 확인을 거친다.
- 로컬에서 PowerShell로 `$env:EMAIL_PREVIEW_PORT='3311'; node scripts/preview-email-nurturing.mjs`를 실행하면 가상 데이터로 테스트할 수 있다. 초기화는 미리보기에서 변경한 모든 강의의 데이터를 지운다. 실제 메일과 예약 작업은 실행하지 않는다.
