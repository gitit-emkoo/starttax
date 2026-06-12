# 10_backend_architecture.md

# 스타트텍스 백엔드 아키텍처 설계서

---

# 1. 문서 목적

본 문서는 스타트텍스 MVP의 백엔드 구현 구조를 정의한다.

이 문서는 Cursor 또는 개발자가 다음을 구현할 때 기준으로 사용한다.

- 프로젝트 폴더 구조
- Prisma 모델 구조
- API 라우터 구조
- 서비스 레이어 구조
- 룰 엔진 구조
- 파일 파서 구조
- 신고값 생성 엔진
- 결산 엔진
- Validation 미들웨어
- 상태 머신
- 세무사용 자료 내보내기

본 문서는 `docs/01~09` 설계서를 실제 백엔드 코드 구조로 변환하기 위한 최종 기술 설계서다.

---

# 2. 백엔드 핵심 원칙

## 2-1. SSoT 원칙

모든 백엔드 코드는 `docs/` 폴더의 01~10번 문서를 기준으로 구현한다.

코드 작성 시 문서와 충돌하는 임의 판단을 하지 않는다.

---

## 2-2. 판단형 AI 금지

스타트텍스는 판단형 AI 서비스가 아니다.

백엔드는 다음 구조로 구현한다.

```text
정의된 데이터
+
정의된 상태값
+
정의된 룰
+
사용자 확정
→ 결과 산출
```

---

## 2-3. 룰 기반 계산 엔진

세무/회계 로직은 자연어 판단이 아니라 코드화된 룰 엔진으로 구현한다.

예:

```text
IF account_title == 접대비
AND amount > 30000
AND proof_type IN (대표자개인카드, 일반영수증, 증빙없음)
THEN tax_adjustment_trigger = ENTERTAINMENT_VIOLATION
```

---

## 2-4. 상태 머신 우선 구조

모든 핵심 데이터는 상태값을 가진다.

```text
RAW
→ NEED_REVIEW
→ USER_CONFIRMED
→ ACCOUNTING_CONFIRMED
→ FILED_CONNECTED
→ CLOSING_CONNECTED
```

상태 전이는 반드시 상태 머신 서비스에서만 처리한다.

개별 API 핸들러에서 상태를 직접 변경하지 않는다.

---

# 3. 추천 기술 스택

| 항목 | 추천 |
|---|---|
| Runtime | Node.js |
| Framework | NestJS 또는 Express/Fastify |
| ORM | Prisma |
| DB | PostgreSQL |
| File Storage | S3 호환 스토리지 |
| Queue | BullMQ 또는 Cloud Task |
| Auth | JWT |
| API Spec | OpenAPI/Swagger |

초기 MVP는 `NestJS + Prisma + PostgreSQL` 구조를 우선 추천한다.

---

# 4. 프로젝트 폴더 구조

```text
starttax-backend/
├─ docs/
│  ├─ 01_product_overview.md
│  ├─ 02_screen_interaction_spec.md
│  ├─ 03_tax_filing_flows.md
│  ├─ 04_data_logic_spec.md
│  ├─ 05_accounting_tax_rules_final.md
│  ├─ 06_closing_and_pricing_gate.md
│  ├─ 07_api_contract.md
│  ├─ 08_validation_error_rules.md
│  ├─ 09_ui_state_rules.md
│  └─ 10_backend_architecture.md
│
├─ prisma/
│  ├─ schema.prisma
│  └─ migrations/
│
├─ src/
│  ├─ main.ts
│  ├─ app.module.ts
│  ├─ common/
│  │  ├─ enums/
│  │  ├─ errors/
│  │  ├─ guards/
│  │  ├─ interceptors/
│  │  ├─ validators/
│  │  └─ utils/
│  ├─ corporations/
│  ├─ users/
│  ├─ subscriptions/
│  ├─ uploads/
│  ├─ parsers/
│  ├─ transactions/
│  ├─ accounting/
│  ├─ vat/
│  ├─ payroll/
│  ├─ withholding-tax/
│  ├─ payment-statements/
│  ├─ insurance-total-salary/
│  ├─ assets/
│  ├─ closing/
│  ├─ exports/
│  └─ admin/
```

---

# 5. 핵심 모듈 책임

## 5-1. corporations

법인 기본정보 관리.

주요 책임:

- 회사 생성
- 사업자번호 저장
- 주업종코드 저장
- 과세연도 설정
- 중간 가입 여부 관리

핵심 테이블:

- Corporation
- CorporateMetaProfile

---

## 5-2. uploads

파일 업로드 관리.

주요 책임:

- 파일 저장
- 파일 형식 검증
- 중복 업로드 감지
- 파서 엔진 호출

핵심 테이블:

- UploadedFile
- UploadedStatementSnapshot

---

## 5-3. parsers

파일 파싱 전담.

주요 책임:

- 홈택스 엑셀 파싱
- 카드 CSV 파싱
- 계좌 CSV 파싱
- 급여대장 엑셀 파싱
- 신고 PDF 요약값 추출

중요 원칙:

```text
거래자료 Excel/CSV
→ 행 단위 transaction_raw 생성

신고자료 PDF
→ 검증 테이블에 합계값만 저장
```

---

## 5-4. transactions

거래 원자료 관리.

주요 책임:

- transaction_raw 생성
- 거래 목록 조회
- 거래 상세 조회
- 거래 상태 관리
- 사용자 확인 처리

핵심 테이블:

- TransactionRaw
- TransactionReviewQuestion
- TransactionUserAnswer

---

## 5-5. accounting

회계처리 엔진.

주요 책임:

- 계정과목 확정
- 복식부기 생성
- 부가세 상태 연결
- 미지급비용/선납세금 처리
- 결산 연결 준비

핵심 테이블:

- AccountingLedger
- JournalEntry
- JournalEntryLine

---

## 5-6. vat

부가세 신고값 생성.

주요 책임:

- 공제/불공제 집계
- 전자 외 매입 분류
- 면세/영세/제외 처리
- 부가세 신고값 생성

핵심 테이블:

- VatFiling
- VatFilingLine

---

## 5-7. payroll

급여 데이터 관리.

주요 책임:

- 직원 관리
- 월별 급여 스냅샷
- 미지급 급여 처리
- 비과세 처리
- 원천세 연결

핵심 테이블:

- Employee
- MonthlyPayrollSnapshot

---

## 5-8. withholding-tax

원천세 신고값 생성.

주요 책임:

- 급여 스냅샷 기반 원천세 신고값 생성
- 미지급 급여 포함
- 지방소득세 계산
- 접수증 연결

핵심 테이블:

- WithholdingTaxFiling

---

## 5-9. payment-statements

지급명세서 트리거 및 제출값 생성.

주요 책임:

- 프리랜서 지급 감지
- 일용직 지급 감지
- 기타소득 지급 감지
- 퇴직소득 지급 감지
- 제출값 생성

핵심 테이블:

- PaymentStatementTrigger
- PaymentStatementFiling

---

## 5-10. insurance-total-salary

보수총액 신고.

주요 책임:

- 연간 급여 집계
- 직원별 보수 생성
- 일용/초단시간 합계 생성
- 공단 입력값 생성

핵심 테이블:

- InsuranceTotalSalaryFiling

---

## 5-11. assets

자산/감가상각 관리.

주요 책임:

- 비품 자산 등록
- 감가상각 계산
- 차량 등록 감지
- 차량 등록 시 NEED_EXPERT_REVIEW 전환

핵심 테이블:

- AssetLedger
- DepreciationSchedule

---

## 5-12. closing

결산 엔진.

주요 책임:

- 결산 가능 상태 판정
- NEED_DATA_COMPLETION 판정
- NEED_EXPERT_REVIEW 판정
- 세무조정 룰 적용
- 법인세 신고값 생성

핵심 테이블:

- ClosingStatus
- ClosingRun
- ClosingAdjustment
- CorporateTaxResult
- OutOfScopeEvent

---

## 5-13. subscriptions

상품/게이트 관리.

주요 책임:

- 정기신고 상품
- 통합상품
- 결산 추가상품
- 결산 권한 확인

핵심 테이블:

- Subscription
- Payment
- ClosingPermission

---

## 5-14. exports

세무사용 자료 내보내기.

주요 책임:

- 거래 원장 생성
- 신고값 요약 생성
- 접수증 묶기
- 자산/감가상각 자료 생성
- 범위 밖 이벤트 리포트 생성
- ZIP 패키지 생성

핵심 테이블:

- ExportJob
- ExportFile

---

# 6. Prisma 핵심 모델 그룹

Prisma 스키마는 다음 그룹으로 구성한다.

```text
1. User / Corporation
2. Subscription / Payment
3. Upload / Parser
4. Transaction
5. Accounting / Journal
6. VAT
7. Payroll / Withholding
8. Payment Statements
9. Insurance Total Salary
10. Assets / Depreciation
11. Closing / Corporate Tax
12. Exports
13. Audit Log
```

---

# 7. 필수 Enum 목록

## 7-1. TransactionStatus

```text
RAW
NEED_REVIEW
USER_CONFIRMED
ACCOUNTING_CONFIRMED
FILED_CONNECTED
CLOSING_CONNECTED
```

## 7-2. VatStatus

```text
DEDUCTIBLE
NON_DEDUCTIBLE
EXEMPT
ZERO_RATED
OUT_OF_SCOPE
```

## 7-3. ClosingStatus

```text
AVAILABLE
NEED_DATA_COMPLETION
NEED_EXPERT_REVIEW
BLOCKED
```

## 7-4. PayrollPaymentStatus

```text
PAID
ACCRUED_UNPAID
```

## 7-5. SubscriptionPlan

```text
REGULAR_ONLY
REGULAR_PLUS_CLOSING
CLOSING_ADDON
```

## 7-6. ProofType

```text
ELECTRONIC_TAX_INVOICE
PAPER_TAX_INVOICE
CARD
CASH_RECEIPT
SIMPLE_RECEIPT
PERSONAL_CARD
NO_PROOF
```

## 7-7. OutOfScopeEventType

```text
INVESTMENT
CAPITAL_INCREASE
RCPS
SAFE
CONVERTIBLE_BOND
OVERSEAS_SALES
FOREIGN_CURRENCY
MANUFACTURING_COST
COMPLEX_INVENTORY
REAL_ESTATE_RENTAL
ADVANCE_PAYMENT_TO_REPRESENTATIVE
RELATED_PARTY_TRANSACTION
FINANCIAL_INVESTMENT
BUSINESS_VEHICLE
VEHICLE_LEASE_RENTAL
DONATION
COMPLEX_TAX_CREDIT
BAD_DEBT
RETIREMENT_PENSION_COMPLEX
```

## 7-8. TaxAdjustmentTrigger

```text
ENTERTAINMENT_VIOLATION
VEHICLE_LOCK
VAT_NON_DEDUCTIBLE
DEPRECIATION_REQUIRED
PREPAID_TAX
UNPAID_EXPENSE
CARRYFORWARD_LOSS
```

---

# 8. 상태 머신 서비스

## 8-1. 위치

```text
src/common/state-machine/state-machine.service.ts
```

## 8-2. 책임

- 상태 전환 검증
- 금지 전환 차단
- 상태 변경 Audit Log 기록
- 관련 후속 이벤트 실행

## 8-3. 허용 상태 전환

```text
RAW → NEED_REVIEW
RAW → USER_CONFIRMED
NEED_REVIEW → USER_CONFIRMED
USER_CONFIRMED → ACCOUNTING_CONFIRMED
ACCOUNTING_CONFIRMED → FILED_CONNECTED
FILED_CONNECTED → CLOSING_CONNECTED
```

---

# 9. 룰 엔진 구조

## 9-1. 위치

```text
src/accounting/rules/
```

## 9-2. 파일 구조

```text
rules/
├─ account-classification.rules.ts
├─ vat.rules.ts
├─ proof.rules.ts
├─ entertainment.rules.ts
├─ vehicle.rules.ts
├─ asset.rules.ts
├─ payment-statement.rules.ts
├─ out-of-scope.rules.ts
└─ closing-adjustment.rules.ts
```

## 9-3. 룰 엔진 실행 순서

```text
1. account-classification.rules
2. proof.rules
3. vat.rules
4. entertainment.rules
5. vehicle.rules
6. asset.rules
7. payment-statement.rules
8. out-of-scope.rules
9. closing-adjustment.rules
```

---

# 10. 파일 파서 구조

## 10-1. 위치

```text
src/parsers/
```

## 10-2. 파서 목록

```text
parsers/
├─ hometax-excel.parser.ts
├─ card-csv.parser.ts
├─ bank-csv.parser.ts
├─ payroll-excel.parser.ts
├─ filing-pdf-scanner.ts
└─ parser-registry.ts
```

## 10-3. 파서 원칙

| 자료 | 처리 |
|---|---|
| 거래자료 Excel/CSV | transaction_raw 행 생성 |
| 신고자료 PDF | validation summary만 생성 |
| 급여대장 Excel | payroll snapshot 생성 |
| 기존 세무사 자료 | migration profile 생성 |

---

# 11. 신고값 생성 엔진

## 11-1. 원천세

- **급여 확정 연쇄 반응(Side-Effect) 아키텍처 규칙**:
  - `payroll` 모듈에서 월별 급여 대장 스냅샷 확정 API(`POST /payroll/monthly-snapshot`)가 성공하는 즉시, 이벤트 버스 또는 내부 도메인 이벤트를 트리거한다.
  - 이 이벤트를 구독하는 `withholding-tax` 모듈의 서비스 레이어는 해당 귀속월의 정기 원천세 신고 테이블을 자동 조회한 뒤, 확정된 인원수와 총지급액, 국세/지방세를 계산하여 데이터를 자동으로 최신화(**Upsert**)하도록 연동 아키텍처를 강제한다.

```text
monthly_payroll_snapshot
→ withholding_tax_filing
```

주의:

```text
payroll_payment_status == ACCRUED_UNPAID
여도 원천세 신고값에 포함
```

## 11-2. 부가세

```text
accounting_ledger
→ vat_status 집계
→ vat_filing
```

## 11-3. 지급명세서

```text
payment_statement_trigger
→ payment_statement_filing
```

## 11-4. 보수총액

```text
monthly_payroll_snapshot 연간 집계
→ insurance_total_salary_filing
```

---

# 12. 결산 엔진 구조

## 12-1. 위치

```text
src/closing/
```

## 12-2. 결산 실행 순서

```text
1. closing_status 검증
2. 상품 권한 검증
3. 최종 사용자 확인 검증
4. 확정 회계데이터 집계
5. 세무조정 룰 적용
6. 법인세 신고값 생성
7. 결과 저장
```

## 12-3. 결산 진입 조건

```text
closing_status == AVAILABLE
subscription_permission == ENABLED
final_user_confirmation == true
```

## 12-4. 결산 차단 조건

```text
closing_status == NEED_DATA_COMPLETION
OR closing_status == NEED_EXPERT_REVIEW
OR closing_status == BLOCKED
```

---

# 13. Validation 미들웨어

## 13-1. 위치

```text
src/common/validators/
```

## 13-2. 주요 Validator

```text
state-transition.validator.ts
file-upload.validator.ts
transaction.validator.ts
vat-status.validator.ts
payroll.validator.ts
filing.validator.ts
bank-balance.validator.ts
closing.validator.ts
subscription-gate.validator.ts
```

## 13-3. 미들웨어 단계에서 반드시 가둘 것

| 항목 |
|---|
| RAW 거래 결산 연결 차단 |
| NEED_REVIEW 거래 신고값 생성 차단 |
| 접대비 3만원 초과 증빙 위반 |
| 업무용 승용차 락 |
| 은행 기말잔액 불일치 |
| 급여 미확정 월 |
| 신고 접수증 누락 |
| 범위 밖 이벤트 발생 |
| 결산 상품 권한 없음 |

---
## 13-4. 글로벌 에러 핸들링 & 인터셉터 규칙
- **구현 위치**: `src/common/errors/` 및 `src/common/interceptors/`
- **처리 로직**:
  - 모든 API 컨트롤러 및 미들웨어 단계에서 발생하는 세무/유효성 4xx, 5xx 에러는 글로벌 예외 필터(Exception Filter)에서 공통 인터셉트한다.
  - 에러 응답 객체 조립 시, 프론트엔드 및 문서 연동 규격을 위해 `BANK_BALANCE_MISMATCH`, `PAYROLL_UNCONFIRMED`와 같은 **순수 대문자 스네이크 케이스(Pure Uppercase Snake Case)** 형식의 에러 코드로 변환하여 JSON 리스폰스를 내려주도록 강제한다.
# 14. Audit Log

## 14-1. 목적

세무 데이터는 변경 이력이 중요하다.

모든 핵심 상태 변경은 Audit Log에 저장한다.

## 14-2. 기록 대상

| 이벤트 |
|---|
| 거래 상태 변경 |
| 계정과목 확정 |
| 부가세 상태 변경 |
| 신고값 생성 |
| 접수증 업로드 |
| 결산 상태 변경 |
| 범위 밖 이벤트 감지 |
| 상품 권한 변경 |
| 관리자 수정 |

---

# 15. 관리자 기능 구조

초기 MVP에서는 자동화가 어려운 중간 가입/이어하기 데이터 입력을 관리자가 처리할 수 있어야 한다.

## 관리자 기능

| 기능 |
|---|
| 기존 세무사 자료 업로드 |
| migration profile 생성 |
| 급여 누적값 입력 |
| 부가세 신고값 입력 |
| 자산명세 입력 |
| 가수금/미지급비용 입력 |
| 선납세금 입력 |
| 범위 밖 이벤트 수동 등록 |
| 거래 상태 수동 보정 |

---



# 16. 세무사용 자료 내보내기 구조

## 16-1. Export Job (비동기 background worker 큐 연동)
대용량 파일 압축 및 데이터 집계 시 발생하는 Gateway Timeout을 방지하기 위해 비동기 백그라운드 큐 아키텍처를 가동한다.
- **기술 스택**: `BullMQ` 또는 `Cloud Task`를 활용한 인메모리/큐 인프라 구성
- **동작 흐름**:
  1. 유저가 패키지 생성 요청을 보내면 즉시 `ExportJob` 테이블에 `PENDING` 상태로 레코드를 적재하고 `jobId`를 즉시 반환(202 Accepted)한다.
  2. Background Worker가 큐에서 태스크를 인계받아 파일 압축 프로세스를 `PROCESSING` 상태로 진행한다.
  3. 압축이 완료되면 S3 스토리이에 업로드 후 상태를 `COMPLETED`로 변경하고 다운로드 URL을 맵핑한다.

## 16-2. Export 관련 DB 스키마 설계 설계 규칙
- `ExportJob` 테이블: `id`, `corporation_id`, `status` (PENDING / PROCESSING / COMPLETED / FAILED), `zip_file_url`, `created_at`

---

# 17. 결제/상품 게이트 구조

## 17-1. 상품 판정 순서

```text
1. closing_status 확인
2. subscription_plan 확인
3. closing_permission 확인
4. 결산 진입 또는 결제 게이트 표시
```

## 17-2. 정기신고 상품

```text
REGULAR_ONLY
+
closing_status == AVAILABLE
→ CLOSING_ADDON_REQUIRED
```

## 17-3. 통합상품

```text
REGULAR_PLUS_CLOSING
+
closing_status == AVAILABLE
→ 결산 진입 가능
```

## 17-4. 범위 밖 이벤트

```text
closing_status == NEED_EXPERT_REVIEW
→ 상품과 무관하게 결산 차단
```

---

# 18. 테스트 전략

## 18-1. Unit Test

필수 테스트:

| 테스트 |
|---|
| 상태 전환 |
| 부가세 룰 |
| 접대비 룰 |
| 차량 락 |
| 감가상각 |
| 지급명세서 트리거 |
| 결산 상태 판정 |
| 상품 게이트 |

## 18-2. Integration Test

필수 시나리오:

| 시나리오 |
|---|
| 카드 업로드 → 자동분류 → 부가세 신고값 생성 |
| 급여 스냅샷 → 원천세 → 지급명세서 |
| 비품 구매 → 감가상각 → 결산 연결 |
| 범위 밖 이벤트 → 전문가 검토 상태 |
| 정기신고 상품 → 결산 추가 결제 게이트 |
| 통합상품 → 결산 직접 진입 |
| NEED_REVIEW 거래 존재 → 결산 차단 |

---

# 19. 구현 순서 추천

## Phase 1. Core Data

1. Prisma schema
2. Corporation/User
3. TransactionRaw
4. AccountingLedger
5. StateMachine

## Phase 2. Upload & Parser

1. File upload
2. Hometax parser
3. Card parser
4. Bank parser
5. Parser validation

## Phase 3. Accounting Rules

1. 자동분류 룰
2. 부가세 룰
3. 접대비 룰
4. 차량 락
5. 자산 룰

## Phase 4. Filing Engines

1. 원천세
2. 부가세
3. 지급명세서
4. 보수총액

## Phase 5. Closing & Gate

1. 결산 상태 판정
2. 상품 게이트
3. 결산 엔진
4. 자료 내보내기

## Phase 6. Admin & Export

1. 중간 가입 관리자 입력
2. 세무사용 자료 패키지
3. Audit Log
4. 운영자 보정 기능

---

# 20. 최종 핵심 요약

스타트텍스 백엔드는 다음 구조로 구현한다.

```text
파일 업로드
→ 파서
→ 원자료
→ 룰 엔진
→ 회계 확정
→ 신고값 생성
→ 접수증
→ 결산 판정
→ 결산 또는 자료 내보내기
```

핵심은 다음 5가지다.

| 핵심 |
|---|
| 상태 머신 기반 데이터 흐름 |
| 룰 기반 회계/세무 엔진 |
| 결산 가능 범위 제한 |
| 상품은 권한 게이트만 제어 |
| 범위 밖 이벤트가 있어도 자료 누적은 계속 유지 |
