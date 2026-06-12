# Phase C 설계: 카드 Reconciliation (카드값 납부)

> **SSoT**: `docs/17` §4-2·§4-3·§4-7~§4-9·§10, `docs/11`, `docs/19` · AP: `docs/21`  
> **선행 완료**: Phase A (발생 전표), Phase B/B-2 (월 장부·사용 요약 drill-down)  
> **상태**: **C-a 완료 (2026-05-29)** · **C-b 진행 중 (2026-05-31~)** — suggestion·카드사별 미지급·2카드 분리 출금 실기기 Pass  
> **회계 SSoT**: `docs/17` §4-7~§4-9, §10-1-1 (2026-05-31 확정) · AP는 `docs/21`

---

## 0. 설계 확정 사항

### 0-0. 회계 구조 SSoT (2026-05-31 — `docs/17`·`docs/21`)

| 주제 | 문서 |
|------|------|
| 출금≠비용, 증빙 연동, BANK 라우터, CHECK 예외 | `docs/17` §4-7, §10-1-1 |
| 카드 vs AP 이원, 선급금 | `docs/17` §4-8~§4-9 |
| **카드** Reconciliation (본 문서) | `docs/20` |
| **AP** Reconciliation (C-b 후) | `docs/21` |

---

### 0-1. `TransactionProcessingKind` (`transaction_raw`)

| 항목 | 확정 |
|------|------|
| **위치** | `TransactionRaw.processingKind` |
| **역할** | 원거래가 **일반 비용 발생**인지 **카드값 납부 후보**인지 구분하는 **라우팅 필드** |
| **값** | `EXPENSE_OCCURRENCE` \| `BANK_SETTLEMENT_CANDIDATE` \| `BANK_DUPLICATE_IGNORED` |
| **설정 주체** | **Parser 아님** — Parser 이후 **`CardSettlementClassifier`** 가 설정 |
| **기본값** | `EXPENSE_OCCURRENCE` (카드·기타 소스), BANK는 분류 후 결정 |

### 0-2. C-a Allocation

| 항목 | 확정 |
|------|------|
| **허용 타입** | `CALENDAR_MONTH` **만** |
| **사용자 입력** | **없음** — 「카드값 납부 맞아요」 시 **출금액 전액·출금월(서울 기준) 1줄 자동** 저장 |
| **앱 역할** | 카드 CSV로 **발생·미지급 누적**은 이미 알고 있음. 통장 출금은 **상계 확인만** |
| **C-a 비포함** | 사용자 월별 금액 분할, 거래 단위 매칭, 청구기간 자동 분해 → **C-b 이후** |

### 0-3. 레거시 오분류 (BANK → 비용 잘못 확정)

| 항목 | 확정 |
|------|------|
| **C-a** | **탐지** + `reconciliationStatus` **ATTENTION** + **수동 수리 가이드** (문서·UI 안내) |
| **C-a 금지** | 기존 잘못 확정 전표의 **자동 롤백·일괄 수정** |
| **C-b 이후** | **가이드·일괄 제안** UX — 사용자 **명시 확인 후** 수리. **자동 롤백·무확인 일괄 수정 금지** |

### 0-4. 제품·UX 원칙 (구현 고정)

Phase C부터 최우선 기준:

> **「회계적으로 맞다」만으로는 부족하다.**  
> **초기 스타트업 대표가 실제로 이해하고 따라올 수 있는가.**

회계 구조는 정교하게, **사용자 mental model은 단순하게** 유지한다.

| # | 원칙 |
|---|------|
| 1 | **거래 검토**와 **카드값 납부** 흐름 **절대 혼합 금지** — 다른 리스트·상태·버튼 구조. 거래 검토 = 「어디에 썼는지」 / 카드값 납부 = 「통장에서 카드값이 빠져나간 것」 |
| 2 | 카드값 후보는 **비용 검토처럼 보이면 안 됨**. 사용자 표현: 카드값 납부 · 카드값 정리 · 몇 월 사용분인지 확인. **계정·상계·채무** 노출 금지 |
| 3 | C-a **최우선**: 카드대금이 일반 비용 자동확정·거래 검토 목록 혼입 **방지** → 오분류 방지 → Settlement 분기 |
| 4 | 내부 `PaymentEvent`, UX는 **「카드값 납부 건」** — **카드값 정리** 전용 화면 |
| 5 | Allocation은 **내부 대사용** (발생주의·청구·출금 불일치). C-a UX는 **「맞아요」만** — 자동 1줄 기록 |
| 6 | `transaction-level` allocation·복잡 거래 연결 → **C-a 금지** |
| 7 | `reconciliationStatus`는 readiness와 분리. **C-a는 `OK` \| `ATTENTION`만** — `BLOCKED`는 **C-b 이후** (조기 「장부 마감 못 함」 경험 방지) |
| 8 | `SettlementJournalService` 단일 진입점 — 정산은 **채무 상계 이벤트**, `JournalEntryService` 발생·VAT·비용 흐름과 **혼합 금지** |
| 9 | 실기기 1순위 검증: 사용자가 카드값 납부를 **「또 비용 입력」**으로 오해하지 **않는가** |

### 0-6. C-b 제품·UX 원칙 (2026-05-29 확정)

> **C-b는 ERP식 카드 정산 입력 화면이 되면 안 된다.**  
> 사용자가 청구주기·월별 금액을 **직접 계산·분할 입력**하지 않는다.  
> 앱이 카드 사용·통장 출금·카드 설정을 보고 **자동 제안**하고, 사용자는 **맞아요 / 한 번 더 확인**만 한다.

| # | 원칙 |
|---|------|
| 1 | **Allocation 자동 제안 우선** — `AllocationSuggestionService`가 breakdown 생성. **빈 수기 그리드 UI 금지** |
| 2 | **청구주기·결제일** — DB에는 `billingCycle`, `paymentDay` 등 **내부 전용**. **사용자 결제일 입력·확인 UI 금지**. 통장 **실제 출금일**(`PaymentEvent.paymentDate`)이 SSoT |
| 3 | **카드사별 발생·상계·미지급** — 통장 **출금 1행 = PaymentEvent 1건 = 확인 1번**. 법인카드 2장이면 **「확인할 카드값」2건**, 각각 「맞아요」. **합산 출금 1건 split 금지** |
| 4 | **`reconciliationStatus = BLOCKED`** — **기본값 아님**. 회사 **strict 모드**(또는 전문가 모드)에서만. 기본은 **ATTENTION** — readiness와 **계속 분리** |
| 5 | **월 마감 버튼** — **readiness**가 결정. reconciliation ATTENTION만으로 기본 사용자의 마감 흐름을 **과도하게 막지 않음** |
| 6 | **오분류 수리** — 탐지 + 가이드 + **일괄 제안(1회 확인)**. **자동 롤백·무확인 일괄 수정 금지** |
| 7 | **통장 카드대금 무확인 자동 POSTED** — C-b에서도 **금지** (항상 사용자 확인) |

**사용자가 흔히 혼동하는 점 (앱이 교육해야 함):**

```text
카드 사용     → 비용 발생 (이미 거래 검토·B-2 「어디에 썼나」)
카드값 납부   → 채무 상계 (카드값 정리 화면만)
```

### 0-5. 통장 업로드 · `linkedBankAccountId` 라우팅 (MVP)

| 항목 | 확정 |
|------|------|
| **BANK 업로드** | `corporation_bank_account_id` **필수** — 어떤 통장 CSV인지 지정 |
| **CARD 업로드** | CREDIT 카드 **2장 이상**이면 `corporation_payment_card_id` **필수** — 1장이면 자동 연결 |
| **분기 조건** | `WITHDRAW` + 카드 `issuerKey` 적요 매칭 + 카드 `linkedBankAccountId` = 업로드 통장 ID **모두** 일치할 때만 카드 분기 |
| **CHECK** | 위 조건 충족 시 `BANK_DUPLICATE_IGNORED` (카드 CSV 비용만 SSoT) |
| **CREDIT** | 위 조건 + 카드대금 키워드 + issuer **정확히 1장** 매칭 시 `BANK_SETTLEMENT_CANDIDATE` |
| **issuer 2장 이상 매칭** | `EXPENSE_OCCURRENCE` 유지 (오탐·합산 split 방지) |
| **불일치** | 연결 통장 없음·다른 통장·issuer만 매칭 → **`EXPENSE_OCCURRENCE` 유지** (오탐 방지) |
| **입금** | 비용·카드 파이프라인 제외 → `BANK_DUPLICATE_IGNORED` |

---

## 1. Phase C 목적

### 1-1. 해결하는 문제

초기 법인은 매달:

1. **카드로 비용을 쓰고** (발생 시점 — 이미 Phase A에서 처리)
2. **나중에 통장에서 카드대금을 출금**한다 (정산 시점 — Phase C)

현재 `BANK_CSV` 업로드 건이 일반 거래 파이프라인을 타면 **출금 = 비용 + 보통예금**으로 잘못 확정될 수 있어, 발생주의·채무 구조가 깨진다 (`docs/17` §10-1 금지).

Phase C는 **카드 사용 전표**와 **카드대금 출금(상계) 전표**를 분리하고, 출금액이 **어느 달 카드 사용분에 해당하는지**를 Allocation으로 기록하여, 결산·대사 가능한 장부를 만든다.

### 1-2. 제품 철학

- 사용자: **「내 손안의 세무사, 단 신고만 안 해줌」** — 쉬운 표현, 최소 확인 (§0-4)
- 내부: **발생주의 + 복식부기 + 채권·채무 상계** — `JournalEntry`·`ClosingAudit` 정합성 유지
- **월 장부 마감**(`readiness`)과 **카드값 정리**(`reconciliationStatus`)는 **별도 축** (§10)
- **회계는 내부에서 강해지고, 사용자는 쉽게 느껴야 한다**

### 1-3. 비목표 (Phase C 전체)

- 법인세·`ClosingRun`·세무조정
- TAX_INVOICE / 일반 미지급금 정산
- 매출 ↔ 입금 Reconciliation
- OOS 자동 판정 엔진
- 신고·급여 hard-block
- 통장 출금 무조건 자동 정산 (오탐 방지 — 사용자 확인 필수)

---

## 2. 카드 사용 전표와 카드대금 출금 전표 구조

### 2-1. 발생 전표 (카드 사용) — 기존 유지

**시점**: 카드 승인·사용일 (`transaction_date`, 캘린더 귀속월)  
**소스**: `CARD_CSV` 등 → `TransactionRaw` → `JournalEntryService` (`entryKind = OCCURRENCE`)

| 구분 | DEDUCTIBLE (3줄) | 그 외 VAT (2줄) |
|------|------------------|-----------------|
| 차변 | 비용(`account_title`/`sub_account_title`) | 비용 |
| 차변 | 부가세대급금 | — |
| 대변 | 카드미지급금 (`sub_account_title` = 카드사 보조, 예: 우리카드) | 카드미지급금 |

- 비용·VAT는 **여기서 1회만** 인식한다.
- `docs/17` §4-5: **비용 귀속월 ≠ 카드 청구·결제월** 이 정상이다.

### 2-2. 정산 전표 (카드대금 출금) — Phase C 신규

**시점**: 통장 출금일 (`payment_date`)  
**소스**: `BANK_CSV` 출금 → `PaymentEvent` → `SettlementJournalService` (`entryKind = CARD_SETTLEMENT`)

```text
전표일: 통장 출금일
적요: (예) 법인카드 ○○카드 ○월분 대금

차변  카드미지급금    {출금액}
대변  보통예금              {출금액}
```

| 원칙 | 내용 |
|------|------|
| 비용 재기록 | **금지** — 정산 전표에 비용·부가세 라인 없음 |
| VAT | 없음 |
| 금액 | 통장 출금액 **통** 1장 (`docs/17` §10-1) |
| 상대계정 | `JournalEntryService.buildJournalEntryPlan()` **사용 금지** |

### 2-3. 두 전표의 관계

```text
[발생] 카드 사용 N건 ──► 카드미지급금 ↑ (부채 증가)
[정산] 통장 출금 1건 ──► 카드미지급금 ↓ (부채 감소) / 보통예금 ↓
[Allocation] 정산 1건 ──► 출금액이 귀속하는 사용월·거래 설명 (전표와 별도)
```

**잔액 검증 (누적):**

```text
카드미지급금 잔액 =
  Σ(발생 전표 대변 카드미지급금)
  − Σ(정산 전표 차변 카드미지급금)
```

---

## 3. PaymentEvent 모델

정산 이벤트의 **주 엔티티**. 일반 비용 `TransactionRaw` 검토 흐름과 **분리**한다.

### 3-1. Prisma 스키마 (설계안)

```prisma
enum PaymentEventKind {
  CARD_SETTLEMENT   // Phase C-a
  // AP_PAYMENT      // Phase C+ (미지급)
  // TAX_PAYMENT     // Phase C+
}

enum PaymentEventStatus {
  CANDIDATE         // 감지됨, 사용자 미확인
  CONFIRMED         // 사용자 「카드값 납부 맞음」 확인
  POSTED            // 정산 전표 POSTED
  VOID              // 취소 (역처리 정책은 C-a에서 최소)
}

model PaymentEvent {
  id                String              @id @default(cuid())
  corporationId     String              @map("corporation_id")

  kind              PaymentEventKind
  status            PaymentEventStatus  @default(CANDIDATE)

  /// 통장 원거래 (BANK_CSV TransactionRaw). 1:1
  bankTransactionId String              @unique @map("bank_transaction_id")

  paymentDate       DateTime            @map("payment_date") @db.Date
  amount            Decimal             @db.Decimal(18, 2)

  /// Phase C-a: nullable. C-b: 카드사·보조계정 매핑
  cardIssuerKey     String?             @map("card_issuer_key")
  subAccountTitle   String?             @map("sub_account_title")

  journalEntryId    String?             @unique @map("journal_entry_id")
  memo              String?

  confirmedAt       DateTime?           @map("confirmed_at")
  confirmedByUserId String?             @map("confirmed_by_user_id")
  postedAt          DateTime?           @map("posted_at")

  createdAt         DateTime            @default(now()) @map("created_at")
  updatedAt         DateTime            @updatedAt @map("updated_at")

  corporation       Corporation         @relation(...)
  bankTransaction   TransactionRaw      @relation(...)
  journalEntry      JournalEntry?       @relation(...)
  allocations       PaymentAllocation[]

  @@index([corporationId, paymentDate])
  @@index([corporationId, status])
  @@map("payment_events")
}
```

### 3-2. JournalEntry 확장 (설계안)

```prisma
enum JournalEntryKind {
  OCCURRENCE        // 기존: 거래 1건 = 발생 전표
  CARD_SETTLEMENT   // 정산: PaymentEvent 1건
}

model JournalEntry {
  // 기존 필드 ...
  transactionId   String?            @unique  // OCCURRENCE만 필수
  paymentEventId  String?            @unique  // CARD_SETTLEMENT만 필수
  entryKind       JournalEntryKind   @default(OCCURRENCE)
}
```

- **제약**: `entryKind`와 FK 조합은 서비스·DB check로 강제 (둘 다 null / 둘 다 채움 금지).

### 3-3. TransactionRaw 확장 (확정, C-a)

```prisma
enum TransactionProcessingKind {
  EXPENSE_OCCURRENCE           // 기본: 카드·세금계산서 등 비용 발생
  BANK_SETTLEMENT_CANDIDATE      // 카드대금 출금 후보 — 비용 파이프라인 제외
}

model TransactionRaw {
  // 기존 필드 ...
  processingKind TransactionProcessingKind @default(EXPENSE_OCCURRENCE) @map("processing_kind")
}
```

- **설정 시점**: 업로드 Parser는 `processingKind`를 판단·설정하지 않는다. `BANK_CSV` 행 저장 후 **`CardSettlementClassifier`** 가 후보 여부를 판정하여 갱신한다.
- `BANK_SETTLEMENT_CANDIDATE` 건은:
  - `auto-classify` → 비용 계정 제안 **하지 않음**
  - `confirm` / `confirm-classification` → **차단**
  - `PaymentEvent` 생성·연결만 허용

---

## 4. PaymentAllocation 모델

**전표 = 장부 기록** / **Allocation = 대사·설명·연결 정보** (`docs/17` §10-2).

### 4-1. Prisma 스키마 (설계안)

```prisma
enum AllocationAttributionType {
  CALENDAR_MONTH    // C-a: { year, month, amount }
  TRANSACTION       // C-b: 특정 TransactionRaw ID
  BILLING_PERIOD    // C-b: billing_period_key
}

model PaymentAllocation {
  id                String                    @id @default(cuid())
  paymentEventId    String                    @map("payment_event_id")
  corporationId     String                    @map("corporation_id")

  attributionType   AllocationAttributionType
  amount            Decimal                   @db.Decimal(18, 2)

  year              Int?
  month             Int?
  transactionId     String?                   @map("transaction_id")
  billingPeriodKey  String?                   @map("billing_period_key")

  createdAt         DateTime                  @default(now()) @map("created_at")
  updatedAt         DateTime                  @updatedAt @map("updated_at")

  paymentEvent      PaymentEvent              @relation(...)
  transaction       TransactionRaw?           @relation(...)

  @@index([paymentEventId])
  @@index([corporationId, year, month])
  @@map("payment_allocations")
}
```

### 4-2. 무결성 규칙

| 규칙 | 설명 |
|------|------|
| 합계 일치 | `Σ allocation.amount = paymentEvent.amount` (POSTED 전 필수) |
| 귀속월 | C-a: `CALENDAR_MONTH`만. `year`+`month`+`amount` 필수 |
| API (C-a) | `attributionType`은 `CALENDAR_MONTH`만 허용 — `TRANSACTION`/`BILLING_PERIOD` 요청 시 거부 |
| 거래 링크 | C-b: `transactionId` 사용 시 해당 건은 `CARD_CSV` + `ACCOUNTING_CONFIRMED` |
| 중복 | 동일 `paymentEventId` + 동일 `(year, month)` 중복 라인 금지 (서비스 검증) |

---

## 5. SettlementJournalService 책임

**단일 진입점** — Controller·다른 서비스에서 정산 전표 라인 직접 생성 금지.

### 5-1. 책임

| 메서드 (개념) | 역할 |
|---------------|------|
| `createSettlementFromPaymentEvent` | CONFIRMED `PaymentEvent` → 2줄 전표 생성, `entryKind=CARD_SETTLEMENT`, 차대 검증 |
| `voidSettlement` | (C-a 최소) POSTED 취소·전표 DRAFT/삭제 정책 |
| `assertNotExpenseJournal` | BANK 후보에 비용 라인 생성 시도 시 예외 |

### 5-2. 하지 않는 것

- 비용 계정·VAT 판단
- 카드 사용 발생 전표 생성 (기존 `JournalEntryService`)
- Allocation 자동 최적화 (C-b)

### 5-3. 트랜잭션 경계

`prisma.$transaction` 내:

1. `PaymentEvent.status` → POSTED
2. `JournalEntry` + `JournalEntryLine` 2줄
3. `ClosingAudit` (선택: `CARD_SETTLEMENT_POSTED`)
4. 해당 월 `reconciliationStatus` 재평가 (비동기 가능)

---

## 6. BANK_CSV 오분류 방지 규칙

**Phase C-a 최우선** — 후보 UI보다 먼저 적용한다.

### 6-1. 파이프라인 분기

```text
BANK_CSV 업로드 → Parser → TransactionRaw (RAW)
       ↓
CardSettlementClassifier (서버, Parser 아님)
       ↓
  ┌────┴────┐
  │ 후보     │ 일반 비용
  ▼         ▼
processingKind = BANK_SETTLEMENT_CANDIDATE    EXPENSE_OCCURRENCE
       ↓                              ↓
PaymentEvent CANDIDATE 생성          기존 auto-classify / review
비용 confirm 차단                    (변경 없음)
```

### 6-2. 차단 지점 (필수)

| 진입점 | 규칙 |
|--------|------|
| `ClassificationService.autoClassify` | `BANK_SETTLEMENT_CANDIDATE` → 스킵 또는 NO_OP |
| `confirm-classification` | 동일 건 → `SETTLEMENT_NOT_EXPENSE` 오류 |
| `confirmTransaction` | 동일 건 → 동일 오류 |
| `JournalEntryService` | `processingKind` 검사 — 후보 건 거부 |

### 6-3. 이미 오분류된 데이터 (레거시)

**C-a (확정):**

- 탐지: `BANK_CSV` + 비용 차변 + `ACCOUNTING_CONFIRMED` + 카드대금 적요 패턴
- `reconciliationStatus` → **ATTENTION**, `ClosingAudit` `MISCLASSIFIED_BANK_AS_EXPENSE`
- UI/문서: **수동 수리 가이드** (예: NEED_REVIEW 롤백·재분류 절차 안내)
- **자동 롤백·일괄 전표 수정 금지** — 운영 데이터 자동 변경 위험 회피

**C-b 이후:** 일괄 탐지·롤백 UX, strict `BLOCKED` 정책 별도 설계

---

## 7. 카드대금 후보 감지 기준

`CardSettlementClassifier` — 규칙 기반, LLM 없음.

### 7-1. 입력

- `TransactionRaw`: `sourceType=BANK_CSV`, 출금 금액, `merchantName`/적요, `rawPayload`

### 7-2. 1차 규칙 (AND)

| # | 조건 |
|---|------|
| 1 | 금액이 출금 (음수 또는 출금 컬럼 > 0) |
| 2 | `|amount|` ≥ 최소 금액 (예: 1,000원, 설정 가능) |
| 3 | 적요·거래처가 **카드대금 화이트리스트** 키워드 포함 |

**화이트리스트 예:** `신한카드`, `삼성카드`, `KB카드`, `하나카드`, `우리카드`, `NH카드`, `현대카드`, `롯데카드`, `카드대금`, `카드결제`, `체크카드`, `CARD`, `BC카드` 등 (설정 파일·DB 테이블)

### 7-3. 제외 (블랙리스트)

- `급여`, `원천`, `대출`, `이자`, `국세`, `지방세`, `4대보험`, `임대`, `보증` 등
- 동일 적요·금액·일자 기존 `PaymentEvent` 존재

### 7-4. 출력

- `processingKind = BANK_SETTLEMENT_CANDIDATE`
- `PaymentEvent` upsert (`status=CANDIDATE`, `amount=|출금액|`, `paymentDate=거래일`)
- **자동 POSTED 금지**

### 7-5. C-b 확장

- `CorporationPaymentCard` + `issuerKey` · `paymentCardId` 매칭
- 청구주기·결제일과 출금일 근접성 — **AllocationSuggestionService 입력**
- 통장 출금 패턴 **자동 추정** → 사용자 **확인/수정** (§0-6)

---

## 8. 사용자 확인 UX

**거래 검토와 분리** — 「카드값 납부 확인」 전용 흐름.

### 8-1. 용어 매핑

| 내부 | 사용자 표현 |
|------|-------------|
| PaymentEvent | 카드값 납부 |
| CARD_SETTLEMENT | 통장에서 나간 카드값 |
| PaymentAllocation | 몇 월 사용분인지 확인 |
| POSTED + allocation OK | 카드값 정리 완료 |
| 카드미지급금 상계 | (노출 안 함) |
| 차변/대변 | (노출 안 함) |

### 8-2. 화면 흐름 (C-a — 구현·검증 완료)

```text
이번 달 장부 상태
  └─ [카드값 납부 정리 필요] (reconciliationStatus = ATTENTION)
        └─ 카드값 납부 확인 목록
              └─ 행: 5/27 · 623,423원 · 우리카드결제
                    └─ [카드값 납부 맞아요] → [맞아요]
                          └─ [완료] (allocation 출금월 1줄 자동)
```

- **거래 검토** (`/transactions`) 목록·카운트에 후보 건 **포함하지 않음**
- 홈·장부에서만 진입

### 8-3. 화면 흐름 (C-b — 설계)

```text
카드값 납부 확인 목록
  └─ 행 선택 (통장 출금 1건 = 카드사 1건)
        └─ (앱 자동 제안 로드)
              ├─ 단일월·단일카드·고확신
              │     └─ [카드값 납부 맞아요] → 「1월 ○○ + 2월 ○○ 맞나요?」→ [맞아요]
              └─ 저확신
                    └─ ATTENTION · 「한 번 더 확인해 주세요」 (수기 그리드 없음)

법인카드 2장 → 목록에 **확인할 카드값 2건** (우리 출금 1건 + 신한 출금 1건)
```

### 8-4. 확인 전·후 상태

| 단계 | PaymentEvent | 전표 | 사용자 메시지 |
|------|----------------|------|---------------|
| 감지 | CANDIDATE | 없음 | 확인이 필요해요 |
| 제안 (C-b) | CANDIDATE | 없음 | 「○월 ○○ + ○월 ○○ 맞나요?」 (PaymentEvent당 단일 카드) |
| 확인 | POSTED | CARD_SETTLEMENT 2줄 | 카드값 납부 확인 완료 |
| 완료 | POSTED + allocation | 2줄 | 카드값 정리 완료 |

---

## 9. Allocation 원칙

### 9-1. 목적 (`docs/17` §10-2)

- 월별 **발생 손익**(캘린더 비용)과 **결제·상계**가 결산 시 대사 가능해야 함
- 「2월 캘린더 비용 ≠ 2월 통장 출금」은 **정상** — Allocation으로 설명

### 9-2. C-a: CALENDAR_MONTH · 출금월 1줄 자동 (완료)

예: 5/27 출금 623,423원 → `{ year: 2026, month: 5, amount: 623423 }` **1줄 자동** (사용자 입력 없음).

- UI: **「카드값 납부 맞아요」→「맞아요」** 만
- 서버: `POST .../confirm` 시 `buildDefaultSettlementAllocations()` — C-b에서 suggestion 경로로 **확장**, 단일월·단일카드는 **동일 fallback**

**C-a에서 하지 않음:** 거래 단위 매칭, 청구기간 자동 분해, 다카드 분할, 사용자 월별 금액 입력.

### 9-3. C-b: Allocation 자동 제안 (확정)

**엔진:** `AllocationSuggestionService`

| 입력 | 용도 |
|------|------|
| `PaymentEvent` (출금일·금액·적요) | 정산 이벤트 |
| `CorporationPaymentCard` (결제일·청구주기) | billing period 산출 |
| CARD_CSV 발생 합 (카드·월별) | breakdown 금액 |
| 통장 출금 패턴 (과거 POSTED) | 결제일 **추정·제안** |

**출력 (내부):**

| attribution | 저장 |
|-------------|------|
| `BILLING_PERIOD` | suggestion·audit용 `billingPeriodKey` (예: `2026-01-10~2026-02-09`) |
| `CALENDAR_MONTH` | `PaymentAllocation` **실제 저장** — 월별 breakdown |

**사용자 UX:**

- 다월(단일 카드): 「**1월 30만 + 2월 50만** 맞나요?」
- 다카드: **통장 출금 건마다** 「**우리카드 40만** 맞나요?」「**신한카드 35만** 맞나요?」 — **합산 1건 split UI 없음**
- **금액·월 직접 입력 폼 없음** — 제안 수락 또는 저확신 안내

**API:** `GET .../suggestion` → `POST .../confirm` `{ acceptSuggestion: true }`  
`PUT .../allocations` — **모바일 미노출**. suggestion payload 검증·내부·strict 수리용.

**C-b에서 하지 않음:** `TRANSACTION` 단위 allocation UI (내부 엔진·audit용 optional만).

### 9-4. 부분·복수 정산

- 한 출금 < 청구 합: Allocation 합 = 출금액만 (잔여 미지급은 다음 정산)
- 한 출금 > 한 달: 여러 `CALENDAR_MONTH` 라인
- 한 달 여러 출금: 같은 `year/month`에 여러 PaymentEvent의 allocation 합 ≤ 해당 월 카드 사용 합 (경고)

---

## 10. 월 마감 readiness와 reconciliationStatus 분리

### 10-1. readiness (Phase B, 유지)

`CorporationMonthClosing.readinessStatus`:

- 해당 월 `transaction_date` 거래: 미확정 0, 전표 차대 OK
- **카드대금 통장 출금 여부와 무관**
- `closedAt` 설정 가능 조건 **변경 없음**

### 10-2. reconciliationStatus (Phase C 신규)

`CorporationMonthClosing` JSON 필드 또는 enum:

```prisma
enum MonthReconciliationStatus {
  OK          // 후보 없음 또는 모두 정리 완료
  ATTENTION   // 미처리 후보, allocation 미입력, 레거시 오분류 등
  BLOCKED     // C-b 이후만 사용 (C-a API·평가기에서 emit 금지)
}
```

| 상태 | 동작 |
|------|------|
| OK | 장부 화면 카드값 안내 없음 |
| ATTENTION | 「카드값 납부 정리 필요」— **기본 정책**. **readiness·월 마감 버튼 비활성화 안 함** |
| BLOCKED | **strict 모드만** — allocation 불일치·오분류 확정 등. **월 마감 버튼 비활성**(readiness CLOSABLE이어도). 메시지: 「전문가 확인이 필요해요」 |

**strict 모드 설정:** `CorporateMetaProfile.reconciliationStrictMode` (기본 `false`).  
**평가:** `evaluateMonthReconciliation()` — 기본 ATTENTION emit; strict일 때만 BLOCKED 승격 조건 적용.

### 10-3. 평가 시점

- 통장 업로드·분류 완료 후
- PaymentEvent POSTED / Allocation 저장 후
- `GET /closing/monthly-summary` 시 재계산 (Phase B evaluate와 동일 패턴)

### 10-4. ClosingAudit 코드 (예)

- `CARD_SETTLEMENT_CANDIDATE_DETECTED`
- `CARD_SETTLEMENT_POSTED`
- `CARD_SETTLEMENT_ALLOCATION_COMPLETE`
- `MISCLASSIFIED_BANK_AS_EXPENSE`

---

## 11. Phase C-a 범위

| # | 항목 |
|---|------|
| 1 | `TransactionProcessingKind` + BANK 파이프라인 분기 |
| 2 | `CardSettlementClassifier` + 화이트/블랙리스트 |
| 3 | 비용 `confirm` / `JournalEntryService` **차단** |
| 4 | Prisma: `PaymentEvent`, `PaymentAllocation`, `JournalEntryKind` |
| 5 | `SettlementJournalService` + CARD_SETTLEMENT 2줄 전표 |
| 6 | API: candidates, confirm, allocations, balance (최소) |
| 7 | `reconciliationStatus` ATTENTION + `monthly-summary` 확장 |
| 8 | 모바일: **카드값 납부 확인** (목록 → 맞아요 → 출금월 allocation 자동) |
| 9 | 단일 카드사 (보조계정 `법인카드` 또는 issuer 1개) |
| 10 | 단위·통합 테스트 (§14 C-a) — **jest 25/25 + 실기기 E2E Pass (2026-05-29)** |

**C-a 완료 정의 (2026-05-29 선언):**

- 통장 신용카드 대금 → **거래 검토 분리**, 카드값 납부 흐름
- 사용자 확인 후 **카드미지급금 ↔ 보통예금** 상계
- **readiness**와 **reconciliation** 독립 동작
- 카드 사용(발생)과 카드값 납부(상계) **별도 흐름** 실기기 검증

**C-a에서 하지 않음:** 다카드, 청구주기 DB, `BILLING_PERIOD` suggestion, BLOCKED strict, 자동 allocation 제안, **레거시 오분류 자동 롤백**.

---

## 12. Phase C-b 범위 (2026-05-29 승인)

### 12-1. 목표

allocation·다카드·청구주기·잔액 대사를 **앱이 제안**하고, 사용자는 **맞아요 / 한 번 더 확인**만 한다.  
**ERP식 월별 금액 분할 입력·항상 BLOCKED 마감·무확인 자동 POSTED 금지.**

### 12-2. 구현 우선순위 (C-b-1 → C-b-2)

| 순서 | 항목 | 산출물 |
|------|------|--------|
| 1 | **카드사 결제일·청구주기 모델링** | `CorporationPaymentCard` 확장, 카드사 프리셋, 결제수단 설정 UX, 통장 패턴 추정 |
| 2 | **AllocationSuggestionService** | `GET .../suggestion`, confirm 연동, C-a 단일월 fallback |
| 3 | **카드사별 보조·CARD 업로드 연결** | `UploadedFile.corporationPaymentCardId`, 발생·상계 `subAccountTitle`, CARD 업로드 카드 선택 |
| 4 | **카드별 잔액 대사** | `cardPayableBalance` + `byCard[]`, 사용자 언어 UI |
| 5 | **reconciliation BLOCKED strict** | `reconciliationStrictMode`, T17 |
| 6 | **오분류 수리 가이드·일괄 제안** | 탐지 유지 + 확인 후 수리 (자동 롤백 없음) |

### 12-3. C-b 완료 정의

| # | 기준 |
|---|------|
| 1 | 결제일·청구주기 기반 **allocation 자동 제안** |
| 2 | 사용자 **제안 확인만**으로 POSTED |
| 3 | **2카드 이상** — 통장 **출금 N건**, 각 PaymentEvent **단일 카드** suggestion + 「맞아요」 |
| 4 | **카드미지급금 잔액** 사용자 언어 표시 |
| 5 | reconciliation **ATTENTION(기본) / BLOCKED(strict)** — readiness **독립** |
| 6 | 레거시 오분류 — **가이드·일괄 제안**, 자동 롤백 없음 |
| 7 | **T15~T17** + jest Pass (T15 = 다카드 **분리 출금** 2건) |

### 12-4. C-b에서 하지 않을 것

| 제외 | 이유 |
|------|------|
| 사용자 **월별 금액 직접 분할** UI | §0-6 — ERP식 입력 금지 |
| 통장 카드대금 **무확인 자동 POSTED** | 항상 금지 |
| AP / 세금계산서 / 미지급 정산 | 별도 스프린트 |
| 매출 ↔ 입금 Reconciliation | C-b 이후 |
| 홈 「법인카드」 **IA 대개편** | C-b-2 이후 |
| ERP식 마감·정산 화면 | 제품 철학상 금지 |
| **자동 롤백·무확인 일괄 전표 수정** | §0-3·§0-6 |

### 12-5. 스키마 초안 (C-b migration — 승인 후 적용)

#### `CorporationPaymentCard` 확장

```prisma
enum BillingCycleKind {
  CALENDAR_MONTH           // 1일~말일 (기본)
  MONTH_START_TO_NEXT      // N일~익월 N-1 (예: 10~익9)
}

enum CardSettingSource {
  USER_CONFIRMED
  ISSUER_PRESET
  INFERRED_FROM_BANK
}

// CorporationPaymentCard 필드 추가:
paymentDayOfMonth     Int?              @map("payment_day_of_month")     // 1–31, null=미설정
billingCycleKind      BillingCycleKind  @default(CALENDAR_MONTH) @map("billing_cycle_kind")
billingCycleStartDay  Int?              @map("billing_cycle_start_day")  // MONTH_START_TO_NEXT 시 시작일
payableSubAccountTitle String?          @map("payable_sub_account_title") // 카드미지급금 보조 (예: 우리카드)
paymentDaySource      CardSettingSource? @map("payment_day_source")
billingCycleSource    CardSettingSource? @map("billing_cycle_source")
```

#### `CorporateMetaProfile` 확장

```prisma
reconciliationStrictMode Boolean @default(false) @map("reconciliation_strict_mode")
```

#### `PaymentEvent` 확장

```prisma
paymentCardId       String?  @map("payment_card_id")  // 단일 카드 매칭 (nullable, 다카드는 null)
suggestionSnapshot  Json?    @map("suggestion_snapshot") // confirm 시 수락한 제안 audit
suggestionConfidence String? @map("suggestion_confidence") // HIGH | LOW

// FK: paymentCardId → CorporationPaymentCard
```

#### `PaymentAllocation` 확장

```prisma
paymentCardId String? @map("payment_card_id")  // PaymentEvent 1건당 단일 카드
// FK → CorporationPaymentCard. 기존 CALENDAR_MONTH + amount 유지
```

#### (선택) `CardIssuerPreset` — 시드/설정 테이블

카드사별 기본 `billingCycleKind`, `billingCycleStartDay`, `paymentDayOfMonth` — 온보딩 **제안**용 (사용자 직접 입력 UX 아님).

### 12-6. API 초안 (C-b — `/api/v1/reconciliation`)

| Method | Path | 설명 |
|--------|------|------|
| GET | `/card-settlements/:paymentEventId/suggestion` | allocation·다카드 **자동 제안** (CANDIDATE·POSTED 재조회) |
| POST | `/card-settlements/:paymentEventId/confirm` | body 확장: `{ acceptSuggestion?: boolean }` — `true` 시 suggestion 저장 후 POSTED |
| PUT | `/card-settlements/:paymentEventId/allocations` | **내부·strict 수리** — 모바일 미노출. suggestion schema 검증 |
| GET | `/card-payable/balance` | 응답 확장: `{ total, byCard: [{ paymentCardId, issuerName, balance }] }` |
| GET | `/misclassified-bank-expenses` | 레거시 오분류 목록 + 수리 가이드 |
| POST | `/misclassified-bank-expenses/:transactionId/repair` | **사용자 확인 후** 1건 수리 |
| POST | `/misclassified-bank-expenses/batch-repair-proposal` | 일괄 제안 preview |
| POST | `/misclassified-bank-expenses/batch-repair/confirm` | **1회 확인** 후 일괄 수리 |

**결제수단 (기존 `/corporations/.../payment-setup` — 카드·통장 등록만):**

- 결제일·청구주기 **사용자 API 없음** — issuer **프리set** + POSTED 출금일 **자동 기록**(내부)
- ~~`GET/PATCH .../billing-profile`~~ — **제거** (2026-05-29). allocation은 **출금일 + 카드 CSV** 기준

**`GET /closing/monthly-summary` 확장:**

```json
{
  "reconciliation": {
    "status": "ATTENTION",
    "strictMode": false,
    "unpostedCandidateCount": 1,
    "cardPayableBalance": 450000,
    "cardPayableByCard": [{ "issuerName": "우리카드", "balance": 450000 }],
    "message": "카드값 납부 정리가 필요해요"
  }
}
```

#### `GET .../suggestion` 응답 예

```json
{
  "paymentEventId": "...",
  "totalAmount": 500000,
  "confidence": "HIGH",
  "userMessage": "이번 출금은 1월 30만원 + 2월 20만원 사용분으로 보여요. 맞나요?",
  "cardLines": [
    {
      "paymentCardId": "...",
      "issuerName": "우리카드",
      "amount": 500000,
      "calendarMonths": [
        { "year": 2026, "month": 1, "amount": 300000 },
        { "year": 2026, "month": 2, "amount": 200000 }
      ]
    }
  ],
  "billingPeriodKey": "2026-01-10~2026-02-09"
}
```

다카드 예: 우리카드 CSV 60만 + 신한카드 CSV 50만 → 통장 우리 40만·신한 35만 **출금 2건** → **확인 2번**, 미지급 우리 20만·신한 15만.

**저확신 (`confidence: LOW`):** `confirm` 거부 또는 `acceptSuggestion` 불가 — ATTENTION UX만.

---

## 13. Phase C에서 하지 않을 것

| 제외 | 단계 |
|------|------|
| 법인세·세무조정·`ClosingRun` | C 이후 |
| TAX_INVOICE / 미지급금 AP 정산 | 별도 스프린트 |
| 매출 ↔ 입금 Reconciliation | C-b 이후 |
| OOS 엔진 | C+ |
| 신고·급여 월 마감 hard-block | C+ |
| 통장 카드대금 **무확인 자동** 정산 | 금지 (항상) |
| 거래 검토 화면에 후보 혼합 | 금지 (항상) |
| 사용자에게 차변/대변·계정과목 노출 | 금지 (항상) |
| **C-b:** 사용자 월별 금액 **직접 분할** UI | §0-6 |
| **C-b:** **항상 BLOCKED** reconciliation | strict만 |
| **C-b:** 홈 IA 대개편 | C-b-2 이후 |

---

## 13-1. Phase C-d (후속): AI 분류 보강 계획

> 상태: **지금은 구현하지 않음**.  
> 적용 시점: C-a/C-b 핵심 흐름 안정화 이후.

### 목적

- 규칙 기반에서 `NEED_REVIEW`로 남는 애매한 상호(예: 브랜드 변형, 축약명, 오탈자)를 줄인다.
- 자동분류 정확도를 높이되, 오탐 리스크가 큰 건은 계속 사용자 확인으로 남긴다.

### 적용 원칙 (고정 규칙)

| 원칙 | 내용 |
|------|------|
| **Rule-first** | 1차는 기존 규칙 엔진이 판단. AI는 **보조 단계**로만 호출 |
| **Limited scope** | AI 호출 대상은 기본적으로 `NEED_REVIEW` 후보군만 |
| **Safety gate** | low-confidence는 자동확정 금지, 기존처럼 확인필요 유지 |
| **Auditability** | AI 제안값/근거/모델버전/프롬프트 해시를 감사 로그로 저장 |
| **Accounting guardrail** | 회계 금지 규칙(카드대금 비용 확정 금지 등)은 AI가 절대 우회 불가 |
| **Deterministic fallback** | AI 장애/타임아웃 시 기존 규칙 기반 결과로 즉시 fallback |

### AI-Ready 구현 규칙 (지금부터 반영)

| 항목 | 규칙 |
|------|------|
| 분류 파이프라인 | `rule_result`와 `ai_suggestion`을 구조적으로 분리해 저장 |
| 상태 전이 | AI는 `suggestion`만 생성, 최종 status 전이는 기존 state machine이 담당 |
| 프롬프트 입력 | 최소 필드(`merchantName`, `amount`, `sourceType`, `rawPayload` 일부)만 사용 |
| 민감정보 | 카드번호/계좌번호 등 식별정보는 마스킹 후 전달 |
| 모델 교체성 | 모델/벤더 교체가 가능하도록 AI 어댑터 인터페이스 고정 |
| 비용 제어 | 월 1회 사용 패턴 가정, 회사별 월 호출 상한/캐시 정책 적용 |

### 단계적 도입 시나리오

1. **C-d1**: AI 제안만 노출 (자동확정 없음)
2. **C-d2**: high-confidence 특정 카테고리만 자동확정 후보 허용
3. **C-d3**: 회사별 피드백(사용자 수정 이력) 반영한 개인화

---

## 14. 테스트 시나리오

### 14-1. C-a — 오분류 방지 (최우선)

| ID | 시나리오 | 기대 |
|----|----------|------|
| T1 | BANK 출금 + 적요 `신한카드대금` 업로드 | `processingKind=BANK_SETTLEMENT_CANDIDATE`, PaymentEvent CANDIDATE |
| T2 | T1 건 `confirmTransaction` 호출 | 거부, 비용 전표 없음 |
| T3 | T1 건 `autoClassify` | 비용 `suggested_account_title` 없음 / 스킵 |
| T4 | BANK 출금 + 적요 `급여이체` | `EXPENSE_OCCURRENCE`, 기존 파이프라인 |
| T5 | CARD_CSV 사용 확정 | 기존 3줄/2줄, 대변 카드미지급금 — 회귀 없음 |

### 14-2. C-a — 정산 전표

| ID | 시나리오 | 기대 |
|----|----------|------|
| T6 | CANDIDATE → 사용자 confirm → POST | 차변 카드미지급금 / 대변 보통예금, 비용 라인 0 |
| T7 | POSTED 전표 차변 합 = 대변 합 | balanced |
| T8 | 동일 PaymentEvent 이중 POST | 멱등 또는 거부 |

### 14-3. C-a — Allocation

| ID | 시나리오 | 기대 |
|----|----------|------|
| T9 | 출금 80만, allocation 30+50 | 저장 OK, reconciliation OK |
| T10 | 출금 80만, allocation 30+40 | 검증 실패, POSTED 유지 시 ATTENTION |
| T11 | 2월 사용 140만, 2월 출금 80만 + allocation | 월 마감 CLOSABLE 유지, ATTENTION 가능 |

### 14-4. C-a — readiness 분리

| ID | 시나리오 | 기대 |
|----|----------|------|
| T12 | 5월 카드 사용 전부 CONFIRMED, 통장 미업로드 | readiness CLOSABLE, reconciliation OK |
| T13 | 5월 사용 CONFIRMED, 6월 통장 카드대금 후보 미처리 | readiness CLOSABLE, reconciliation ATTENTION |
| T14 | BANK 카드대금이 비용으로 확정된 레거시 | reconciliation ATTENTION, 수동 수리 가이드 노출, **자동 롤백 없음** |

### 14-5. C-b

| ID | 시나리오 | 기대 |
|----|----------|------|
| T15 | 우리·신한 2카드, 통장 **출금 2건** (카드사별) | 목록 **확인 2건** — 각 PaymentEvent 단일 카드 suggestion → 「맞아요」 |
| T16 | 10~익9 청구, 2/25 출금 | **자동 제안** 1월+2월 breakdown → 사용자 **맞아요** |
| T17 | allocation 합 ≠ 출금, **strict 모드** | reconciliation **BLOCKED**, 월 마감 버튼 비활성. **기본 모드**는 ATTENTION |

---

## 15. API 개요 (C-a — 구현 완료)

Base: `/api/v1/reconciliation`

| Method | Path | 설명 |
|--------|------|------|
| GET | `/card-settlements/candidates` | `?year=&month=` 미처리 후보 |
| POST | `/card-settlements/:paymentEventId/confirm` | 사용자 확인 → POSTED + 전표 + allocation (C-a: 출금월 1줄 자동) |
| PUT | `/card-settlements/:paymentEventId/allocations` | CALENDAR_MONTH breakdown (**내부·C-b suggestion 검증**) |
| GET | `/card-settlements` | 처리 완료·진행 목록 |
| GET | `/card-payable/balance` | 카드미지급금 누적 잔액 |

`GET /closing/monthly-summary` 응답 확장:

```json
{
  "reconciliation": {
    "status": "ATTENTION",
    "unpostedCandidateCount": 1,
    "cardPayableBalance": 450000,
    "message": "카드값 납부 정리가 필요해요"
  }
}
```

---

## 16. 구현 순서 (C-a — **완료**)

| 순서 | 항목 | 비고 |
|------|------|------|
| 1 | **BANK_CSV 오분류 방지** | `CardSettlementClassifier`, confirm 차단, 거래 검토 목록 제외 — T1~T5 |
| 2 | **PaymentEvent** 모델 + migration | `processingKind`, 스키마 |
| 3 | **SettlementJournalService** | CARD_SETTLEMENT 2줄, 발생 흐름과 분리 — T6~T8 |
| 4 | **후보 목록 API** | `GET .../candidates` |
| 5 | **사용자 confirm** | `POST .../confirm` |
| 6 | **Allocation 입력** | `PUT .../allocations`, CALENDAR_MONTH만 — T9~T10 |
| 7 | **reconciliationStatus** | `OK` \| `ATTENTION` only, `monthly-summary` — T11~T14 |
| 8 | **모바일 최소 UX** | 카드값 정리 전용 화면 (§0-4) |
| — | `docs/07_api_contract.md` | 각 API 단계와 동시 갱신 |

**실기기 검증:** §0-4-9 — **Pass (2026-05-29)**.

---

## 17. 구현 순서 (C-b — 승인 후 착수)

| 순서 | 항목 | 비고 |
|------|------|------|
| 1 | **스키마 migration** | §12-5 — `CorporationPaymentCard`, `PaymentEvent`, `PaymentAllocation`, `CorporateMetaProfile` |
| 2 | **카드 billing profile** | 프리셋 + 통장 패턴 추정 + 결제수단 UX (§0-6) |
| 3 | **AllocationSuggestionService** | T16, C-a fallback — T6 회귀 |
| 4 | **confirm + suggestion API** | `GET/POST .../suggestion`, `acceptSuggestion` — §12-6 |
| 5 | **카드사별 보조·CARD 업로드** | `corporationPaymentCardId`, 발생·상계 subAccount, T15 |
| 6 | **카드별 잔액 대사 UI** | §12-6 balance 확장 |
| 7 | **strict BLOCKED** | `reconciliationStrictMode`, T17 |
| 8 | **오분류 수리 API·UX** | batch proposal + confirm, 자동 롤백 없음 |
| 9 | **jest T15~T17** + 실기기 |
| — | `docs/07_api_contract.md` | C-b API 단계와 동시 갱신 |

**C-b 구현 착수 조건:** 본 문서 §12-5·§12-6 **승인** (코드 착수 전).

---

## 18. 문서 간 참조

| 문서 | 관계 |
|------|------|
| `docs/17` §4-2·§4-3·§4-7~§4-9·§10 | 회계 원칙 SSoT |
| `docs/21` | AP Reconciliation (C-b **후**) |
| `docs/19` §5 | Phase B에서 제외했던 Reconciliation → 본 문서 |
| `docs/18` | Phase A 완료, BANK 미정의 |
| `docs/11` | 카드미지급금 / 법인카드 보조 |

---

*작성: Phase C 설계 합의 반영.*  
*§0 확정 + §0-4 UX 원칙 + 전체 승인: 2026-05.*  
*C-a 완료 선언: 2026-05-29.*  
*C-b 설계 승인 (§0-6, §12): 2026-05-29.*  
*C-b 구현 진행: 2026-05-31~ (§17 §4-7~§4-9, §10-1-1과 정합).*
