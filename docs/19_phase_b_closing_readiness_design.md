# Phase B 설계: 월별 결산 준비(Readiness) 기반

> **목표**: 업로드·검토·회계확정 이후, 월/연도 단위로 「이번 달 장부가 마감 가능한가」를 판정.  
> **비목표**: 법인세 계산, `ClosingRun` 실행, 세무조정, **홈택스 제출 대행**.  
> **제품 목적 SSoT:** `docs/01` §1 — 셀프신고 완성. 월 UX 순서: `docs/02` §2-4.

---

## 0. 월 마감 · 신고 · 셀프신고의 관계

### 0-1. 용어 (사용자 ↔ 시스템)

| 사용자 표현 | 시스템 | 설명 |
|---|---|---|
| **마감 준비 중** | `readinessStatus` = `NEED_ACTION` (± reconciliation `ATTENTION`) | 아직 확인·회계확정·정리 잔여 |
| **마감 가능** | `readinessStatus` = `CLOSABLE` | 「이번 달 마감」 버튼 활성 |
| **이번 달 마감함** | `CorporationMonthClosing.closedAt` 설정 | Phase B: 플래그. 결산 엔진과 별개 |
| **카드·미지급 정리** | `reconciliationStatus` (`docs/20`, `docs/21`) | **readiness와 별도 축** — 기본 ATTENTION만으로 월 마감 버튼 막지 않음 |
| **셀프신고 준비 완료** | 신고 플로우 `READY_TO_FILE` + 홈택스 입력값 안내 | **제출은 사용자** (`docs/03`) |

### 0-2. 월별 단계와 상태 (요약)

| 단계 (`docs/02` §2-4) | readiness | reconciliation (카드·AP) |
|---|---|---|
| 카드·계산서 미확정 | `NEED_ACTION` | — |
| 발생 확정, 통장 미업로드 | `CLOSABLE` 가능 | `OK` |
| 통장 업로드, 후보 미처리 | `CLOSABLE` 가능 (기본) | `ATTENTION` |
| strict + allocation 오류 등 | `CLOSABLE`여도 | `BLOCKED` → 월 마감 버튼 비활성 |

### 0-3. 월 마감 ≠ 분기 부가세 ≠ 법인 결산

- **월 마감** = 해당 월 장부·전표 무결성 (`readiness`)
- **부가세 신고** = 분기 누적 → 신고값·입력 안내 → 사용자 제출
- **법인 결산** = 범위 안 셀프 / 범위 밖 자료 패키지 (`docs/15`)

---

## 1. 모델안

### 1-1. `CorporationMonthClosing` (권장명)

`CorporationYearClosing` 대신 **월 단위**가 1차 엔티티. 연도는 `year` + `month` 복합 유니크.

```prisma
model CorporationMonthClosing {
  id             String   @id @default(cuid())
  corporationId  String
  year           Int      // 2026
  month          Int      // 1..12
  monthKey       String   // "2026-05" (API·인덱스용)

  readinessStatus MonthClosingReadinessStatus @default(NOT_READY)
  // CLOSABLE | NEED_ACTION | BLOCKED

  blockedReasons Json?    // ["UNCONFIRMED_TRANSACTIONS", "JOURNAL_IMBALANCE", ...]
  summarySnapshot Json?   // 마지막 집계 시점 카운트·합계 캐시

  evaluatedAt     DateTime?
  closedAt        DateTime?  // 사용자 「월 마감」 확정 시 (Phase B: 플래그만, 결산 엔진 X)

  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  @@unique([corporationId, year, month])
  @@index([corporationId, monthKey])
}
```

**연도 뷰**는 `CorporationMonthClosing` 12건 집계로 제공 (별도 `YearClosing` 테이블은 Phase C 이후).

### 1-2. `ClosingAudit`

`docs/15_closing_scope_rules.md` §13 필드 준수.

```prisma
model ClosingAudit {
  id                    String   @id @default(cuid())
  corporationId         String
  year                  Int?
  month                 Int?
  monthKey              String?

  closingStatus         ClosingStatus?  // 법인 전역 (06번) — 월 판정 시 스냅샷
  previousClosingStatus ClosingStatus?
  readinessStatus       MonthClosingReadinessStatus?

  triggeredRule         String   // e.g. UNCONFIRMED_TRANSACTION_EXISTS
  triggeredEntityType   String?  // Transaction | JournalEntry | CorporationMonthClosing
  triggeredEntityId     String?

  detectedAt            DateTime @default(now())
  resolvedAt            DateTime?
  resolverUserId        String?
  description           String?

  metadata              Json?    // validationCode, counts, etc.
}
```

- **월 readiness 평가**마다 `NEED_ACTION`/`BLOCKED` 전환 시 audit append.
- 법인 전역 `Corporation.closingStatus` (기존 enum) 갱신은 **연말·범위밖**용; Phase B는 **월 단위** 우선.

### 1-3. Enum

```text
MonthClosingReadinessStatus:
  CLOSABLE       — 미확정 0, 전표 차대 OK, (Phase B) 필수 월 데이터 OK
  NEED_ACTION    — NEED_REVIEW / USER_CONFIRMED 잔존
  BLOCKED        — 전표 불균형, RAW 잔존, (선택) 범위밖 이벤트 다수

ClosingStatus (기존, 법인 레벨):
  AVAILABLE | NEED_DATA_COMPLETION | NEED_EXPERT_REVIEW | BLOCKED
```

Phase B에서는 `Corporation.closingStatus`를 **자동 덮어쓰지 않음** (월 API만). 연말 게이트는 Phase C.

---

## 2. API 설계

Base: `/api/v1/closing` (또는 `/corporations/:id/closing`)

### 2-1. 월별 거래·전표 집계

`GET /closing/monthly-summary?year=2026&month=5`

```json
{
  "monthKey": "2026-05",
  "readinessStatus": "NEED_ACTION",
  "transactionCounts": {
    "raw": 0,
    "needReview": 2,
    "userConfirmed": 1,
    "accountingProcessing": 0,
    "accountingConfirmed": 47,
    "totalInMonth": 50
  },
  "journalCounts": {
    "posted": 47,
    "draft": 0,
    "imbalanced": 0
  },
  "amountSummary": {
    "expenseTotal": 12500000,
    "vatInputTotal": 1136363
  },
  "lastEvaluatedAt": "2026-05-21T10:00:00Z"
}
```

- 거래: `transaction_date` (또는 귀속일 필드)가 해당 월.
- 전표: `JournalEntry` + `status=POSTED`, 거래 `ACCOUNTING_CONFIRMED`와 inner join.

### 2-2. 계정별 합계

`GET /closing/account-totals?year=2026&month=5&side=DEBIT|CREDIT|ALL`

```json
{
  "monthKey": "2026-05",
  "lines": [
    {
      "accountTitle": "복리후생비",
      "subAccountTitle": "식대",
      "debitSum": 500000,
      "creditSum": 0,
      "netDebit": 500000,
      "lineCount": 12
    },
    {
      "accountTitle": "부가세대급금",
      "subAccountTitle": null,
      "debitSum": 45454,
      "creditSum": 0,
      "netDebit": 45454,
      "lineCount": 10
    }
  ],
  "totals": { "debitSum": 12500000, "creditSum": 12500000, "balanced": true }
}
```

- `JournalEntryLine` GROUP BY `account_title`, `sub_account_title`.
- Phase B: **발생 전표 합만** (정산·미지급 잔액 대사는 Phase C).

### 2-3. 마감 가능성 판정 (핵심)

`GET /closing/readiness?year=2026&month=5`

```json
{
  "monthKey": "2026-05",
  "readinessStatus": "NEED_ACTION",
  "canCloseMonth": false,
  "reasons": [
    { "code": "UNCONFIRMED_TRANSACTION_EXISTS", "count": 3, "message": "확인이 필요한 거래 2건, 회계 확정 대기 1건" },
    { "code": "JOURNAL_DEBIT_CREDIT_MISMATCH", "count": 0 }
  ],
  "checks": {
    "noRawInMonth": true,
    "noNeedReviewInMonth": false,
    "noUserConfirmedInMonth": false,
    "allConfirmedHavePostedJournal": true,
    "allJournalsBalanced": true
  }
}
```

`POST /closing/readiness/evaluate` — 동일 로직 + `CorporationMonthClosing` upsert + `ClosingAudit` (상태 변경 시).

### 2-4. 처리 상태 카운트 (검토 화면과 동일 기준)

| 카운트 키 | 포함 상태 | 의미 |
|-----------|-----------|------|
| `needReview` | `NEED_REVIEW` | 확인 필요 |
| `accountingPending` | `USER_CONFIRMED` | 분류 확정, 회계 확정 대기 |
| `accountingCompleted` | `ACCOUNTING_CONFIRMED` | 처리 완료 |
| `accountingProcessing` | `ACCOUNTING_PROCESSING` | (표시만) 진행 중 — 카운트에 포함하되 NEED_ACTION 유발 |
| `raw` | `RAW` | 업로드만 된 건 — **BLOCKED** |

**「회계확정대기」** = `userConfirmed` + `accountingProcessing` (UI 라벨 통일).

월 필터: 동일 `monthKey` on `transaction_date`.

---

## 3. 월 마감 상태 정의

| 상태 | 조건 (Phase B) |
|------|----------------|
| **CLOSABLE** | 해당 월 `needReview=0`, `userConfirmed=0`, `raw=0`, 모든 `ACCOUNTING_CONFIRMED`에 POSTED 전표, 전표 차대 합계 일치 |
| **NEED_ACTION** | `NEED_REVIEW` 또는 `USER_CONFIRMED` ≥ 1 |
| **BLOCKED** | `RAW` 존재, 또는 차대 불일치 전표, 또는 CONFIRMED인데 전표 없음 |

**사용자 「월 마감」 버튼** (Phase B): `CLOSABLE`일 때만 활성 → `CorporationMonthClosing.closedAt` 설정 (결산 엔진 미호출).

---

## 4. 모바일 최소안

**화면**: `/(app)/closing` 또는 홈 「이번 달」 카드

| 블록 | 내용 |
|------|------|
| 헤더 | `2026년 5월` + `마감 가능` / `확인 필요` 배지 |
| 카운트 3칸 | 확인 필요 · 회계 확정 대기 · 처리 완료 |
| CTA | 「거래 검토」→ `transactions?month=2026-05` |
| 요약 | 비용 합계(차변 비용 계정), (선택) 부가세대급금 합 |
| 진단 | `reasons[]` 1~3줄 (BLOCKED/NEED_ACTION) |
| 비활성 | 「이번 달 마감」 — CLOSABLE 시만 |

전표 상세·계정별 드릴다운은 **Phase B-2** 또는 웹.

---

## 5. Phase B에서 하지 않을 것

| 제외 | 이유 |
|------|------|
| 법인세·세무조정·`CorporateTaxResult` | Phase C+ |
| `ClosingRun` 실행·조정전표 | 결산 엔진 |
| 카드 **대금 출금** 전표·Allocation | 17 §4-3 |
| TAX_INVOICE / 미지급금 매핑 | Phase C |
| OOS DB·`OutOfScopeEvent` 자동 판정 | Phase C |
| 신고·접수증·급여 월 스냅샷 게이트 | Phase C (readiness에 placeholder만 가능) |
| 전문가 패키지 ZIP | exports 모듈 |
| `FILED_CONNECTED` | 신고 연동 |
| 상품·결제 게이트 | subscriptions |

---

## 6. 구현 순서 (제안)

1. Prisma: `CorporationMonthClosing`, `ClosingAudit`, enum
2. `ClosingReadinessService` (pure rules + tests)
3. `GET readiness` + `GET monthly-summary` + `account-totals`
4. 업로드/confirm 후 **비동기 evaluate** (또는 목록 진입 시)
5. 모바일 월 요약 1화면
6. (선택) 처리완료 상세 전표 표 — UX 완성

---

*Phase B 착수: 본 설계 승인 후 코드.*
