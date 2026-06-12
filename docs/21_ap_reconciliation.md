# Phase D 설계 확정본: AP Reconciliation (세금계산서·미지급금·선급금)

> **SSoT**: `docs/17_accrual_accounting_principles.md` §4-4, §4-6~§4-9, §10-1-1, §11  
> **선행 완료**: Phase C-b 카드 Reconciliation 완료 (`docs/20`)  
> **상태**: **확정본 (구현 착수 기준) · 2026-06-01**

---

## 0. 문서 목적

AP Reconciliation의 목표는 한 줄이다.

```text
증빙으로 발생한 미지급금(또는 선급금)을
통장 지급과 정확히 연결·상계한다.
```

카드 레일(`docs/20`)과 원리는 동일하고, 거래처 키만 다르다.

| 구분 | 카드 레일 (Phase C) | AP 레일 (Phase D) |
|---|---|---|
| 거래처 키 | 카드사 (`CorporationPaymentCard`) | **Vendor / 사업자번호** |
| 부채 계정 | 카드미지급금 | **미지급금** |
| 발생 증빙 | CARD_CSV | TAX_INVOICE, HOMETAX_EXCEL, PAPER_TAX_INVOICE 등 |
| 정산 이벤트 | 카드대금 통장 출금 | Vendor 지급 통장 출금 |
| 사용자 화면 | 카드값 납부 확인 | **미지급금 지급 확인** |

---

## 1. 고정 원칙 (변경 금지)

`docs/17`과 완전 정합으로 고정한다.

1. **출금 ≠ 비용**: `BANK_CSV` 출금만으로 비용 확정 금지.
2. **비용 SSoT = 증빙**: 세금계산서/증빙에서 발생 인식.
3. **이중계상 금지**: 발생이 있으면 지급은 상계 전표만.
4. **당일 분리**: 발생일=출금일이어도 발생/정산 전표 분리.
5. **Vendor는 내부 식별 모델**: ERP식 거래처 마스터 UI 도입 금지.
6. **CHECK 카드 예외 유지**: AP와 혼합 금지 (`docs/17` §10-1-1 #4).

---

## 2. 회계 처리 규칙 (확정)

### 2-1. 발생 전표 (증빙 수취)

소스: `HOMETAX_EXCEL`, `TAX_INVOICE`, `PAPER_TAX_INVOICE`  
시점: 작성일/공급일(캘린더 귀속)

```text
차변  비용 (+ 보조)
차변  부가세대급금
대변  미지급금 / Vendor(사업자번호 보조)
```

### 2-2. 정산 전표 (통장 지급)

소스: `BANK_CSV` + `AP_PAYMENT_CANDIDATE` + 사용자 확인  
시점: 통장 출금일

```text
차변  미지급금 / Vendor
대변  보통예금
```

정산 전표에는 비용·부가세 라인을 넣지 않는다.

### 2-3. 선지급 경로 (출금 선행)

증빙 전 출금:

```text
차변  선급금 / Vendor
대변  보통예금
```

증빙 수취 시:

```text
차변  비용 (+ 부가세대급금)
대변  선급금 / Vendor
```

---

## 3. BANK 출금 라우터 (AP 범위)

`docs/17` §10-1-1의 AP 분기만 구현한다.

| kind | 설명 | 비용 확정 |
|---|---|---|
| `AP_PAYMENT_CANDIDATE` | 미지급금 잔액·Vendor·금액·적요 매칭 지급 | 금지 (상계만) |
| `PREPAID_CANDIDATE` | 증빙 전 출금 | 금지 (선급금만) |
| 미매칭 지급 | NEED_REVIEW/미확인지급 후보 | 금지 |

급여·예수금·대출원금·세금 납부는 AP Vendor 레일이 아니다(별도 kind).

---

## 4. 데이터 모델 확정

### 4-0. `TransactionProcessingKind` 레일 대칭

개념(레일)과 코드 enum은 아래와 같이 대응한다. **카드 enum rename은 D-1 범위 밖** (C-b 완료 코드 유지).

| 레일 | 발생 (개념) | 발생 (코드 enum) | 정산 (개념) | 정산 (코드 enum) |
|---|---|---|---|---|
| 카드 | CARD_OCCURRENCE | `EXPENSE_OCCURRENCE` * | CARD_SETTLEMENT | `BANK_SETTLEMENT_CANDIDATE` |
| AP | AP_OCCURRENCE | `AP_OCCURRENCE` | AP_PAYMENT | `AP_PAYMENT_CANDIDATE` (D-2) |

\* 카드 CREDIT 발생 건만 해당. CHECK·일반 BANK 출금은 별도 kind.

D-1에서 추가하는 enum: **`AP_OCCURRENCE`만**. `AP_PAYMENT_CANDIDATE`는 D-2.

## 4-1. `Vendor` (D-1)

```prisma
enum VendorSource {
  HOMETAX_EXCEL
  TAX_INVOICE
  MANUAL_REVIEW
}

model Vendor {
  id             String       @id @default(cuid())
  corporationId  String       @map("corporation_id")
  businessNumber String       @map("business_number")   // SSoT 키 (10자리, 하이픈 제거)
  tradeName      String       @map("trade_name")        // 상호 (미지급금 보조계정 표시명)
  aliases        String[]     @default([])
  source         VendorSource @map("source")
  lastMatchedAt  DateTime?    @map("last_matched_at")
  isActive       Boolean      @default(true) @map("is_active")
  createdAt      DateTime     @default(now()) @map("created_at")
  updatedAt      DateTime     @updatedAt @map("updated_at")

  transactions TransactionRaw[]

  @@unique([corporationId, businessNumber])
  @@index([corporationId, tradeName])
  @@map("vendors")
}
```

`TransactionRaw` 확장 (D-1):

```prisma
vendorId String? @map("vendor_id")
vendor   Vendor? @relation(...)
```

- **`businessNumber`**: Vendor upsert·매칭 SSoT
- **`vendorId`**: 시스템 join key — 전표·D-2 상계 기준

## 4-2. `ApPaymentEvent` (D-2, 카드 `PaymentEvent`와 분리)

```prisma
enum ApPaymentEventStatus {
  CANDIDATE
  POSTED
  VOID
}

enum ApSettlementKind {
  AP_PAYMENT
  PREPAID
}

model ApPaymentEvent {
  id                String             @id @default(cuid())
  corporationId     String             @map("corporation_id")
  vendorId          String             @map("vendor_id")
  bankTransactionId String             @unique @map("bank_transaction_id")
  status            ApPaymentEventStatus @default(CANDIDATE)
  settlementKind    ApSettlementKind   @map("settlement_kind")
  paymentDate       DateTime           @map("payment_date") @db.Date
  amount            Decimal            @db.Decimal(18, 2)
  subAccountTitle   String?            @map("sub_account_title")
  confirmedAt       DateTime?          @map("confirmed_at")
  confirmedByUserId String?            @map("confirmed_by_user_id")
  postedAt          DateTime?          @map("posted_at")
  createdAt         DateTime           @default(now()) @map("created_at")
  updatedAt         DateTime           @updatedAt @map("updated_at")

  @@index([corporationId, paymentDate])
  @@index([corporationId, status])
  @@map("ap_payment_events")
}
```

## 4-3. `JournalEntryKind` 확장 (D-2)

`CARD_SETTLEMENT`와 분리해 AP 정산 전표 kind를 추가한다.

```prisma
enum JournalEntryKind {
  OCCURRENCE
  CARD_SETTLEMENT
  AP_SETTLEMENT   // D-2
}
```

## 4-4. AP Allocation (D-2 선택)

- 이름: `ApPaymentAllocation`
- 목적: 부분 지급·다건 증빙 상계 설명
- 원칙: 전표와 분리 저장 (`docs/17` §10-2)

## 4-5. 미지급금 보조계정 (D-1)

- AP 발생·정산 전표: **`미지급금 / {Vendor.tradeName}`**
- `docs/11`의 `미지급금 / 일반미지급`은 AP 레일에서 **사용하지 않음**
- 사업자번호는 Vendor 테이블 SSoT, 보조계정에는 상호만 표시 (카드 `카드미지급금 / 우리카드` 패턴)

---

## 5. API

### 5-1. D-1

Base: `/api/v1/transactions`

| Method | Path | 설명 |
|---|---|---|
| PATCH | `/:id/review` | `businessNumber` 입력 → Vendor upsert + `vendorId` 연결 |
| GET | `/:id/detail` | `needsVendorBusinessNumber`, `vendorId` 노출 |

### 5-2. D-2

Base: `/api/v1/reconciliation`

| Method | Path | 설명 |
|---|---|---|
| GET | `/ap-payments/candidates` | 지급 확인 후보 목록 |
| POST | `/ap-payments/:apPaymentEventId/confirm` | 사용자 확인 후 POSTED + 정산 전표 생성 |
| GET | `/ap-payable/balance` | `{ total, byVendor[] }` 잔액 |

`byVendor[]`는 카드 `byCard[]`와 동일 UX 패턴을 따른다.

---

## 6. 사용자 UX 확정

### 6-1. 입력 UX (D-1)

- 사용자에게 Vendor 마스터 CRUD 화면을 강요하지 않는다.
- 업로드(`TAX_INVOICE`, `HOMETAX_EXCEL`)에서 사업자번호 기반으로 자동 생성/매칭.
- **사업자번호 누락**: 업로드 hard fail 금지 → `NEED_REVIEW` → 검토 화면에서 사업자번호 입력 → Vendor 생성.
- **`vendorId` 없으면** 회계 확정·발생 전표 생성 불가.

### 6-2. 지급 확인 UX

- 메시지 예: `이 출금은 ○○임대 6월 임차료 지급으로 보여요. 맞나요?`
- 버튼: `맞아요` 1회
- ERP식 분개 입력/월별 금액 수기 그리드 제공 금지

### 6-3. 잔액 UX

- 장부 상태에서 `미지급금 잔액 byVendor` 노출
- 카드 레일과 화면/엔진 분리 유지

---

## 7. readiness / reconciliation 정책

카드와 동일 정책을 AP에도 적용한다.

- readiness는 장부 무결성 축
- reconciliation은 지급·상계 정리 축
- 기본은 `ATTENTION` 안내, 사용자 기본 흐름 과차단 금지
- strict 차단은 별도 모드에서만 허용

---

## 8. 테스트

### 8-1. D-1 종료 기준 (T18a)

| ID | 시나리오 | 기대 |
|---|---|---|
| T18a-1 | 세금계산서 1건 업로드 | Vendor 생성, `AP_OCCURRENCE`, `vendorId` 연결 |
| T18a-2 | 동일 사업자번호 재업로드 | 동일 Vendor 매칭 |
| T18a-3 | 발생 전표 (과세) | 차변 비용+부가세대급금 / 대변 미지급금(Vendor 보조) |
| T18a-4 | 금지 계정 | 보통예금·가수금 라인 없음 |
| T18a-5 | 사업자번호 누락 | `NEED_REVIEW`, 전표 미생성, hard fail 없음 |
| T18a-6 | 사업자번호 입력 후 | Vendor 생성 + 전표 생성 |
| T18a-7 | 차대 일치 | debit = credit |
| T18a-8 | 면세 (VAT 0) | 차변 비용 / 대변 미지급금, 부가세대급금 없음 |

### 8-2. D-2 종료 기준 (T18~T23)

| ID | 시나리오 | 기대 |
|---|---|---|
| T18 | 임차료 세금계산서 → 통장 지급 | 발생: 미지급금 / 정산: 미지급금↔보통예금, 비용 1회 |
| T19 | 출금 선행 → 세금계산서 | 선급금 → 비용/선급금 상계 |
| T20 | 통장만·증빙 없음 | 비용 확정 금지 (NEED_REVIEW/선급금 후보) |
| T21 | 세금계산서 후 출금 재비용 시도 | 차단 (이중계상 방지) |
| T22 | byVendor 잔액 검증 | 발생−상계=잔액 |
| T23 | 정산 전표 차대 일치 | debit=credit |

---

## 9. 스프린트 범위

### 9-1. Phase D-1 — 발생 ✅ (2026-06-01 실기기 Pass)

**목표:** 세금계산서 → Vendor → 미지급금 발생 전표 (지급/상계 없음)

**포함**
1. `Vendor` 모델 + `vendorId` FK
2. `AP_OCCURRENCE` processingKind
3. `TAX_INVOICE` / `HOMETAX_EXCEL` 파서 `businessNumber` 추출
4. ingest: Vendor upsert/매칭, 사업자번호 누락 → `NEED_REVIEW`
5. 발생 전표: 비용 + 부가세대급금 / 미지급금 (가수금·보통예금 금지)
6. 검토: 사업자번호 입력 API + 모바일 최소 UI
7. 테스트 T18a-1~T18a-8

**제외 (D-2로 미룸)**
- `AP_PAYMENT_CANDIDATE` / `PREPAID_CANDIDATE` BANK 라우터
- `ApPaymentEvent` / `AP_SETTLEMENT` 정산 전표
- 통장 출금 ↔ 미지급금 상계·confirm API
- `byVendor` 잔액 API/UI
- `PAPER_TAX_INVOICE` / `SIMPLE_RECEIPT` AP 경로
- 카드 enum rename (`EXPENSE_OCCURRENCE` → `CARD_OCCURRENCE`)
- ERP식 Vendor 마스터 CRUD

**D-1 완료 조건**
- Vendor 생성/매칭
- `AP_OCCURRENCE` 생성
- 비용 + VAT + 미지급금 전표
- 가수금·보통예금 라인 없음
- `vendorId` 연결
- 차대 일치
- VAT 0(면세) 케이스 포함

### 9-2. Phase D-2 — 지급/상계 ✅ (jest T18·T20~T23 · 2026-06-01)

**목표:** BANK_CSV 출금 → Vendor/사업자번호 기반 미지급금 지급 후보 → 사용자 확인 → 미지급금/보통예금 상계

**포함**
1. `AP_PAYMENT_CANDIDATE` BANK 라우터 (`PREPAID_CANDIDATE` enum·가드만, 라우터는 D-2.1)
2. `ApPaymentEvent` + `AP_SETTLEMENT` 전표
3. 지급 confirm API/모바일 (`맞아요` UX, `closing/ap-payment.tsx`)
4. `GET /reconciliation/ap-payable/balance` + 장부 배너
5. 테스트 T18·T20~T23 green (T19 선지급 → D-2.1)

**실기기 Pass ✅ (2026-06-01)**
- D-1 동일 법인: 매입 세금계산서 → 통장 출금(적요≈상호) → 「미지급금 지급 확인」→ 맞아요
- 카드값 「맞아요」, 미지급금 2건 「맞아요」(박소정1018 포함)

**제외**
- 무확인 자동 POSTED
- 카드 레일과 AP 레일 혼합 처리
- 매출↔입금 레일

---

## 10. 구현 순서

### D-1 (고정)

1. `docs/21` §9 D-1/D-2 재정렬 *(본 문서)*
2. Prisma migration (`Vendor`, `vendorId`, `AP_OCCURRENCE`)
3. jest T18a 스켈레ton
4. 파서 `businessNumber` 컬럼
5. ingest: Vendor upsert + `AP_OCCURRENCE` 라우팅 + `NEED_REVIEW`
6. `journal-entry.builder` + `vendor-payable-sub` + `JournalEntryService` AP 분기
7. 사업자번호 입력 API + 모바일 검토 UI
8. T18a green + 실기기 1건

### D-2 (고정)

1. Prisma (`ApPaymentEvent`, `AP_PAYMENT_CANDIDATE`, `AP_SETTLEMENT`)
2. BANK AP 라우터 + 후보 API
3. confirm API + AP 정산 전표
4. byVendor balance + 모바일
5. T18~T23 + `docs/05` §9-2 반영

---

## 11. 문서 정합 체크

| 문서 | 정합 포인트 |
|---|---|
| `docs/17` | 출금≠비용, 이원 reconciliation, 선급금, BANK 라우터 |
| `docs/20` | 카드 레일과 AP 레일 분리·대칭 |
| `docs/05` §9-2 | 계좌이체 규칙(미지급금/선급금/카드미지급금 상계) |
| `docs/11` | 계정 체계(미지급금/선급금/보통예금 보조) |

---

*확정: 2026-06-01 (C-b 종료 검증 통과 후 AP 착수 기준).*
