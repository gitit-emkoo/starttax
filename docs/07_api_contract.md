# 07_api_contract.md

# 스타트텍스 API 계약서 (API Contract)

---

# 1. 문서 목적

본 문서는 스타트텍스 MVP의 백엔드 API 계약(Contract)을 정의한다.

목적:

- 프론트엔드와 백엔드 간 데이터 형식 통일
- 상태값(Enum) 일관성 유지
- 세무/회계 로직의 API 흐름 표준화
- Cursor 및 개발 AI의 구현 기준 제공
- Validation/Error 구조 통일

---

# 2. API 설계 핵심 원칙

## 2-1. 상태 기반 API 설계

모든 API는 상태 기반으로 동작한다.

예:

```text
RAW
→ NEED_REVIEW
→ USER_CONFIRMED
→ ACCOUNTING_CONFIRMED
→ FILED_CONNECTED
→ CLOSING_CONNECTED
```

---

## 2-2. 서버가 상태를 판단한다

프론트는 상태를 계산하지 않는다.

모든 상태값은 서버 기준으로 내려준다.

---

## 2-3. 결산 엔진은 확정 데이터만 사용한다

다음 상태만 결산 엔진 진입 가능:

```text
ACCOUNTING_CONFIRMED
FILED_CONNECTED
CLOSING_CONNECTED
```

---

# 3. 글로벌 에러 응답 규격 (Error Response Schema)

- 적용 대상: 모든 API 엔드포인트의 4xx, 5xx 에러
- 포맷: JSON

## 구조

```json
{
  "success": false,
  "error": {
    "code": "BANK_BALANCE_MISMATCH",
    "message": "12월 31일 기준 통장 잔액과 장부상 잔액이 일치하지 않습니다.",
    "details": {
      "bank_balance": 71641816,
      "ledger_balance": 71541816,
      "difference": 100000
    }
  }
}
```

---

# 4. API 공통 규격

## 4-1. Base URL

```text
/api/v1
```

---

## 4-2. 공통 성공 응답 구조

```json
{
  "success": true,
  "data": {},
  "meta": {},
  "message": null
}
```

---

## 4-3. 공통 실패 응답 구조

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "확인이 필요한 거래가 존재합니다.",
    "details": {}
  }
}
```

---

## 4-4. 인증 방식

```text
Authorization: Bearer <JWT>
```

---

## 4-5. 시간 기준

모든 시간은:

```text
Asia/Seoul
```

기준 사용.

---

# 5. 회사/유저 API

## GET /companies/me

현재 로그인된 회사 정보 조회.

### Response

```json
{
  "success": true,
  "data": {
    "companyId": "corp_001",
    "companyName": "스타트텍스",
    "businessNumber": "123-45-67890",
    "industryCode": "525101",
    "closingStatus": "AVAILABLE"
  }
}
```

---

## POST /companies

회사 생성.

---

## POST /employees

직원 생성.

### Request

```json
{
  "name": "홍길동",
  "residentType": "LOCAL",
  "salary": 3200000
}
```

---

# 6. 거래자료 업로드 API

## POST /transactions/upload

거래자료 업로드.

지원 형식:

- Excel
- CSV

지원 타입:

- CARD
- BANK
- HOMETAX
- TAX_INVOICE

### Request

```multipart/form-data
file=<excel_or_csv>
upload_type=CARD
```

### Response

```json
{
  "success": true,
  "data": {
    "uploadId": "upl_001",
    "parsedRows": 482
  }
}
```

---

## POST /uploads/filing-pdf

신고 PDF 업로드.

### 처리 원칙

```text
PDF는 검증용 summary 데이터만 저장
```

---

# 7. 거래 조회 및 확정 API

## GET /transactions

거래 목록 조회.

### Query

```text
status=
month=
accountTitle=
vatStatus=
```

---

## GET /transactions/{transactionId}

거래 상세 조회.

---

## POST /transactions/{transactionId}/auto-classify

자동분류 실행.

### 처리 순서

```text
화이트리스트
→ 블랙리스트
→ 그레이리스트
→ 사용자 질문
```

### Response

```json
{
  "success": true,
  "data": {
    "suggestedAccountTitle": "복리후생비",
    "vatStatus": "DEDUCTIBLE",
    "transactionStatus": "NEED_REVIEW"
  }
}
```

---

## POST /transactions/{transactionId}/confirm

유저 거래 확정.

### Request

```json
{
  "selectedAnswer": "EMPLOYEE_MEAL"
}
```

### 처리 흐름

```text
USER_CONFIRMED
→ 복식부기 생성
→ ACCOUNTING_CONFIRMED
```

### Response

```json
{
  "success": true,
  "data": {
    "transactionStatus": "ACCOUNTING_CONFIRMED"
  }
}
```

---

# 8. 급여/원천세 API

## POST /payroll/monthly-snapshot

월 급여 스냅샷 저장.

### Request

```json
{
  "month": "2026-05",
  "employeeId": "emp_001",
  "salary": 3200000,
  "nonTaxableMeal": 200000
}
```

---

## POST /payrolls/{payrollId}/confirm

급여 스냅샷 최종 확정.

### Response

```json
{
  "success": true,
  "data": {
    "confirmed": true
  }
}
```

### 급여 스냅샷 확정 시 백엔드 연쇄 반응(Side-Effect) 규칙

- 유저가 특정 귀속월의 급여 대장을 최종 확정하는 즉시 원천세 신고 스냅샷을 자동 조회/생성(Upsert)한다.
- 인원수, 총급여, 국세, 지방세를 자동 SUM 연산하여 최신 상태를 유지한다.

---

## GET /withholding-tax/{month}

원천세 신고값 조회.

### Response

```json
{
  "success": true,
  "data": {
    "employeeCount": 2,
    "totalSalary": 4200000,
    "nationalTax": 152000,
    "localTax": 15200
  }
}
```

---

# 9. 부가세 API

## GET /vat/{period}

부가세 신고값 조회.

### Response

```json
{
  "success": true,
  "data": {
    "salesVat": 1200000,
    "purchaseVat": 820000,
    "deductibleVat": 780000,
    "nonDeductibleVat": 40000
  }
}
```

---

## POST /vat/{period}/receipt

부가세 접수증 업로드.

---

# 10. 지급명세서 API

## GET /payment-statements

지급명세서 목록 조회.

---

## GET /payment-statements/{statementId}

지급명세서 상세 조회.

---

# 11. 보수총액 API

## GET /insurance-total-salary/{year}

보수총액 신고값 조회.

---

# 12. 자산/감가상각 API

## GET /assets

자산 목록 조회.

---

## POST /assets

자산 등록.

### Response

```json
{
  "success": true,
  "data": {
    "assetId": "asset_001",
    "depreciationStarted": true
  }
}
```

---

# 13. 결산 API

## GET /closing/status

결산 상태 조회.

### Response

```json
{
  "success": true,
  "data": {
    "closingStatus": "AVAILABLE",
    "reasons": []
  }
}
```

---

## POST /closing/start

결산 시작.

### Request

```json
{
  "finalConfirmation": true
}
```

### Response

```json
{
  "success": true,
  "data": {
    "closingRunId": "closing_001",
    "status": "PROCESSING"
  }
}
```

---

# 14. 상품/결제 API

## GET /subscriptions/me

현재 상품 조회.

### Response

```json
{
  "success": true,
  "data": {
    "subscriptionPlan": "REGULAR_PLUS_CLOSING"
  }
}
```

---

## POST /subscriptions/closing-addon

결산 추가 상품 결제.

---

# 15. Validation / Error 규칙

## 대표 에러 코드

| 코드 | 의미 |
|---|---|
| BANK_BALANCE_MISMATCH | 은행 잔액 불일치 |
| UNCONFIRMED_TRANSACTION_EXISTS | 미확정 거래 존재 |
| NEED_EXPERT_REVIEW | 전문가 검토 필요 |
| ENTERTAINMENT_VIOLATION | 접대비 증빙 위반 |
| VEHICLE_LOCK | 업무용 승용차 제한 |
| VALIDATION_ERROR | 일반 검증 실패 |

---

# 16. 세무사용 자료 Export API

## 16-1. 세무사용 자료 패키지 생성 (비동기 Job 방식)

### POST /exports/tax-accountant-package

대용량 압축 및 집계를 위해 비동기 Queue 기반 처리.

### Response (202 Accepted)

```json
{
  "success": true,
  "jobId": "job_tax_export_2026_001",
  "status": "PENDING"
}
```

---

## 16-2. Export Job 상태 조회

### GET /exports/jobs/{jobId}

### Response

```json
{
  "success": true,
  "jobId": "job_tax_export_2026_001",
  "status": "COMPLETED",
  "exportId": "exp_948210",
  "downloadUrl": "/api/v1/exports/exp_948210/download"
}
```

### 상태 흐름

```text
PENDING
→ PROCESSING
→ COMPLETED
→ FAILED
```

---

## 16-3. 중간 가입자 이전 기간 데이터 이월 등록

### POST /companies/midterm-migration

전임 세무사 마감 데이터 이월 등록.

### Request Body

```json
{
  "prepaid_corporate_tax": 450000,
  "accumulated_payroll_amount": 15200000,
  "accrued_unpaid_salary": 0
}
```

### Response

```json
{
  "success": true,
  "message": "중간 가입자 이월 데이터가 성공적으로 반영되었습니다."
}
```

---

# 17. Enum 정의

## TransactionStatus

```text
RAW
NEED_REVIEW
USER_CONFIRMED
ACCOUNTING_CONFIRMED
FILED_CONNECTED
CLOSING_CONNECTED
```

---

## VatStatus

```text
DEDUCTIBLE
NON_DEDUCTIBLE
EXEMPT
ZERO_RATED
OUT_OF_SCOPE
```

---

## ClosingStatus

```text
AVAILABLE
NEED_DATA_COMPLETION
NEED_EXPERT_REVIEW
BLOCKED
```

---

## SubscriptionPlan

```text
REGULAR_ONLY
REGULAR_PLUS_CLOSING
CLOSING_ADDON
```

---

# 18. 최종 핵심 원칙

스타트텍스 API는 다음 흐름을 절대 기준으로 한다.

```text
파일 업로드
→ 원자료 생성
→ 사용자 확인
→ 회계 확정
→ 신고값 생성
→ 접수증 연결
→ 결산 판정
→ 결산 또는 전문가 검토
```

모든 API는:

- 상태 기반
- 룰 기반
- 검증 기반

으로 동작해야 한다.
