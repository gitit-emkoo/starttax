# 30. 부가가치세 셀프 신고 — 범위·집계·홈택스 매핑

> **상태**: 2026-06-02 확정 SSoT (설계·구현·출시 검증 기준). 법령·서식·국세청 안내·현재 코드 대조 후 작성.  
> **목적**: 법인 일반과세자가 **세무사 없이 실제 홈택스 부가세 신고**를 끝낼 수 있도록 — **별지 제21호 칸 단위** 산출·안내·검증까지 정의.  
> **관련**: `docs/03` §4 (UX), `docs/05` §11, `docs/14`, `docs/17` §8, `docs/23` §「1차 vs 출시」, `docs/24` Phase G, `docs/25`, `docs/27`, `docs/31` (홈택스 UI·PPT 대조), `docs/08` §11·§13, `docs/01` §1.  
> **법령·서식 근거 (확인일 2026-06-02)**  
> - 국세청: [부가가치세 과세기간 및 신고납부](https://www.nts.go.kr/nts/cm/cntnts/cntntsView.do?cntntsId=7694&mi=2273)  
> - `부가가치세법` 제48조·제49조 (국가법령정보센터, 시행 2026.1.2.)  
> - `부가가치세법 시행규칙` 제90조제4항 (직전 과세기간 1.5억 미만 법인 = 예정고지)  
> - `부가가치세법 시행규칙` [별지 제21호서식] 일반과세자 부가가치세 신고서 (개정 2026.3.20.)

---

## 0. 확정 원칙

| # | 원칙 |
|---|------|
| 1 | 앱은 **홈택스 제출 대행**을 하지 않는다. **신고값 산출 + 별지 제21호 칸별 입력 안내**까지 (`docs/01` §1). 최종 목표: **홈택스 입력값 = 스타트텍스 안내값** (MVP 범위 내 칸). |
| 2 | UI·API 안내는 **홈택스 신고서 란 번호 (1)~(30)** 및 **㉮㉯㉰** 기호를 그대로 사용한다 (`docs/25` §0 동형). |
| 3 | **추측 금지**: 일정·계산·매핑은 **법령·국세청·별지 제21호**에 근거. 앱에 없는 데이터는 **「홈택스·합계표에서 확인」**. |
| 4 | **원천세 축과 분리**: 부가세 FILED ≠ 원천세 FILED. 게이트·reopen·스냅샷은 **VatFiling 단위** (`docs/29`). |
| 5 | **월 마감 ≠ 신고기간**: `CorporationMonthClosing` = 귀속월, `VatFiling` = 예정/확정 **신고대상기간**. |
| 6 | **본 문서는 부가세 신고 엔진 설계 SSoT**이다. **구조 구현 완료 ≠ 신고 엔진 완료 ≠ 실제 신고 가능** (`docs/23` §「1차 vs 출시」 동형). |
| 7 | **부가세 엔진 출시 완료** = **실제 신고 완료 자료·홈택스 신고서(별지 제21호)와 대조 검증 통과** 후로만 정의한다 (§15). |
| 8 | **거래 = 신고 집계 SSoT**, **전표 = cross-check** (`VAT_JOURNAL_MISMATCH`). 전표 합으로 신고값을 만들지 않는다. |
| 9 | **VatFiling 식별자**는 `Q1`/`Q2`가 아니라 **`2026-H1-PROVISIONAL`**, **`2026-H1-FINAL`** 형식 (`§2-5`). |
| 10 | 구현 시 **§15 실무 오류 방지**를 코드·테스트·리뷰 체크리스트로 **필수** 적용한다. |

### 0-1. 완료 단계 정의 (`docs/23` 동형)

| 단계 | 명칭 | 의미 | 현재 (2026-06-02) |
|------|------|------|-------------------|
| **A** | **설계 SSoT 완료** | 본 문서 확정 — 법인 4회·별지21호·bucket·게이트·대조 기준 | ✅ |
| **B** | **구조 구현 완료** | `VatFiling`·집계 API·UI·중복 탐지·reopen guard·filed **코드 존재** | △ 30-7까지 (30-8·30-9 미완) |
| **C** | **신고 엔진 완료** | §15 대조 검증 **통과** — 실제 회사 2024·2025 신고서 재현 | ❌ |
| **D** | **출시 가능** | C + `enabled: true` + §6 게이트·§16 회귀 테스트 통과 | ❌ |

```text
「부가세 기능 추가」≠ 「대표가 세무사 없이 신고 가능」
D 단계만이 제품 목표(docs/01)와 일치한다.
```

---

## 1. 문서 목적

본 문서는 다음을 정의한다.

1. **법인** 일반과세자의 **연 4회** 부가세 신고 구조 (예정·확정, 과세기간, 기한)  
2. **확정신고 시 예정(·예정고지) 납부분 차감** 규칙과 앱 저장·집계 방식  
3. **매출·매입 집계 SSoT** (거래·vatStatus·증빙 vs 전표 cross-check)  
4. **별지 제21호** ↔ 스타트텍스 필드 **MVP 매핑**  
5. **매출 채널** MVP 포함/제외 (세금계산서 외)  
6. **교차 증빙 중복** 정의·탐지·집계 제외·UX  
7. **셀프 범위·진입 게이트** (`docs/27` 동형)  
8. **VatFiling** 데이터 모델·API·구현 상태

`docs/03` §4는 **화면 단계(V-01~V-05)** UX SSoT. 본 문서는 **세법·홈택스·엔진** SSoT.  
**홈택스 실제 신고 UI·PPT·모의계산 학습 자료**: `docs/31` + `docs/assets/hometax-vat/`.

---

## 2. 법인 부가가치세 신고 구조 (국세청·법령)

### 2-1. 과세기간·예정·확정

국세청 안내 및 `부가가치세법` 구조상 **6개월 = 1 과세기간**, 각 과세기간을 **3개월 예정 + 나머지 확정**으로 나눈다.

| 과세기간 | 신고 구분 | 과세대상기간 (신고대상) | 신고·납부기한 | 신고대상 (국세청) |
|----------|-----------|-------------------------|---------------|-------------------|
| **제1기** (1.1~6.30) | **예정** | **1.1 ~ 3.31** | **4.1 ~ 4.25** | **법인사업자** |
| 제1기 | **확정** | **1.1 ~ 6.30** | **7.1 ~ 7.25** | 법인·개인 일반 |
| **제2기** (7.1~12.31) | **예정** | **7.1 ~ 9.30** | **10.1 ~ 10.25** | **법인사업자** |
| 제2기 | **확정** | **7.1 ~ 12.31** | **다음해 1.1 ~ 1.25** | 법인·개인 일반 |

**법령**

- **예정신고**: `부가가치세법` **제48조** — 예정신고기간 종료 후 **25일 이내** 신고·납부.  
- **확정신고**: `부가가치세법` **제49조제1항** — 과세기간 종료 후 **25일 이내** 신고·납부.  
- **확정 시 중복 신고 제외**: 제49조제1항 **단서** — 제48조에 따라 **이미 예정신고한 과세표준·납부(환급)세액은 확정신고에 다시 넣지 않는다**.

**기한 연장**: 신고기한이 토요일·공휴일이면 **다음 첫 영업일**까지 (국세기본법 — 실무·국세청 안내). 앱은 **법정일**을 표시하고, 연장일은 **「홈택스·국세청 캘린더 확인」** footnote.

### 2-2. 스타트텍스 홈 노출 월

`apps/mobile/src/constants/filingObligations.ts`:

```text
visibleMonths: [1, 4, 7, 10]
```

| 달 | 해당 신고 (법인) |
|----|------------------|
| **4월** | 제1기 **예정** (1~3월) |
| **7월** | 제1기 **확정** (1~6월) |
| **10월** | 제2기 **예정** (7~9월) |
| **1월** | 제2기 **확정** (7~12월) |

**1월 카드**는 **전년 7~12월 확정**이므로 UI에 **「2025년 제2기 확정」**처럼 **과세연도·기수**를 반드시 표기한다.

### 2-3. 신규·중도 개업 법인

국세청 예정신고 안내: **신규사업자**는 **사업개시일(등록신청일) ~ 해당 분기 말**을 최초 예정 과세대상기간으로 신고.

**앱 규칙 (확정)**

- `Corporation.establishedAt`(또는 사업자등록 개업일) **이후** `transactionDate`만 해당 법인의 **첫 신고기간**에 포함.  
- 개업일이 **4월 이후**이면 **4월 예정(1~3월) 의무 없음** → 첫 카드는 **7월 확정(개업월~6.30)** 또는 해당 예정부터 (`docs/08` 중간가입 이월과 별도 — **VatFiling.periodStart**로 처리).

### 2-4. 예정고지 vs 예정신고 (소규모 법인)

국세청·`부가가치세법 시행규칙` **제90조제4항**:

> **직전 과세기간 공급가액 합계 1억 5천만 원 미만**인 **법인사업자** = **예정신고 의무 없음** → **예정고지** (직전 과세기간 **납부세액의 50%**, 4월·10월)  
> 예정고지세액은 **확정신고 시 기납부세액으로 차감** (국세청).  
> **예정고지세액 50만 원 미만**은 징수하지 않을 수 있음 (법령 개정 이력·국세청 안내 — **금액은 홈택스 고지서 SSoT**).

**앱 (MVP)**

| 케이스 | UI |
|--------|-----|
| **일반 법인** (예정신고) | 4·10월 **예정** 플로우 — 집계·홈택스 안내 |
| **예정고지 대상** (1.5억 미만) | 4·10월 카드 **「예정고지 납부 안내」** — **앱 집계 신고값 생성 없음**, 홈택스 고지서·납부만 안내 |
| **예정고지 → 조기환급 등으로 예정신고 선택** | 국세청: 예정신고 시 **예정고지 취소** — **Phase 2** (MVP 제외) |

**판정 입력**: `CorporateMetaProfile.priorPeriodTaxableSupply`(직전 과세기간 공급가액) — **미입력 시 NEED_DATA_COMPLETION**, 1.5억 미만이면 예정고지 경로.

### 2-5. VatFiling 식별자 (DB·API·UI 공통)

**금지**: `Q1`, `Q2`, `2026Q2` — 분기 개념만으로는 예정/확정·과세대상기간이 구분되지 않는다.

| `VatFilingKind` | 표시명 (UI) | `periodStart` | `periodEnd` | 신고기한 `dueDate` |
|-----------------|-------------|---------------|-------------|-------------------|
| `PROVISIONAL_H1` | **2026년 제1기 예정** | 2026-01-01 | 2026-03-31 | 2026-04-25 |
| `FINAL_H1` | **2026년 제1기 확정** | 2026-01-01 | 2026-06-30 | 2026-07-25 |
| `PROVISIONAL_H2` | **2026년 제2기 예정** | 2026-07-01 | 2026-09-30 | 2026-10-25 |
| `FINAL_H2` | **2025년 제2기 확정** *(1월 신고)* | 2025-07-01 | 2025-12-31 | 2026-01-25 |

**유니크 키**: `(corporationId, kind, periodStart)` — 동일 법인·동일 기수·동일 종류 **1행**.

---

## 3. 납부(환급)세액 계산 — 별지 제21호 (법정 구조)

### 3-1. 핵심 산식 (신고서 1면)

`부가가치세법 시행규칙` **별지 제21호** (2026.3.20. 개정) ① 신고내용:

```text
매출세액 ㉮  = (9) 과세표준 및 매출세액 합계
매입세액 ㉯  = (18) 차감계 = (16) 매입세액 합계 − (17) 공제받지 못할 매입세액
납부(환급)세액 ㉰ = ㉮ − ㉯   … (17)란 「납부(환급)세액 (매출세액㉮−매입세액㉯)」

최종 (30) = ㉰ − ㉱ − ㉲ − ㉳ − ㉴ − ㉵ − ㉶ − ㉷ − ㉸ + ㉹
```

| 기호 | 란 | 의미 (별지 제21호) |
|------|-----|-------------------|
| ㉮ | (9) | 매출세액 합계 |
| ㉯ | (18) | 공제 매입세액 (차감계) |
| ㉰ | (17) | **1차** 납부(환급)세액 |
| ㉳ | (23) | 예정신고 **미환급**세액 |
| ㉴ | **(24)** | **예정고지세액** |
| (30) | (30) | **차감·가감하여 납부할 세액(환급받을 세액)** |

**확정신고 시 예정 차감 (법·서식)**

1. **제49조제1항 단서**: 확정 과세대상기간 **전체**를 집계하되, **이미 예정신고한 분(1~3월 또는 7~9월)은 매출·매입 금액을 확정 신고서에 중복 기재하지 않음** (홈택스는 **확정 기간 전체** 입력 + 예정분 제외 로직 — **실무는 홈택스 전자신고가 기간 합산·예정 차감 처리**).  
2. **(24) 예정고지세액**: 해당 과세기간 중 **예정고지로 납부한 세액** (`별지 제21호` 작성방법 (24)란).  
3. **(23) 예정신고 미환급세액**: 예정신고 시 환급 신고했으나 **아직 환급되지 않은 세액** (해당 시).

**앱 저장 (VatFiling)**

| 필드 | 용도 |
|------|------|
| `filingKind` | `PROVISIONAL_H1` \| `FINAL_H1` \| `PROVISIONAL_H2` \| `FINAL_H2` |
| `periodStart` / `periodEnd` | 과세**대상**기간 |
| `dueDate` | 신고·납부 **법정기한** (연장 전) |
| `outputVatTotal` | ㉮ (9) 세액 — **앱 산출분** |
| `inputVatDeductibleTotal` | ㉯ (18) — **앱 산출분** |
| `primaryNetVat` | ㉰ = ㉮ − ㉯ |
| `provisionalPaidTax` | 확정 시 차감: **동일 반기 예정 VatFiling FILED의 납부세액** + 사용자 입력 **(24) 예정고지** |
| `finalPayableVat` | (30) — **MVP: ㉰ − provisionalPaidTax** (㉱~㉹는 0 안내 또는 Phase 2) |
| `status` | `NOT_STARTED` → `REVIEWING` → `READY_TO_FILE` → `FILED` (`docs/03` §4) |

**예정 FILED → 확정 집계**

```text
FINAL_H1.provisionalPaidTax =
  PROVISIONAL_H1(FILED).finalPayableVat   // 1~3월 예정 납부분
  + userInput.provisionalAssessmentTax    // (24) 예정고지 — 홈택스·고지서
```

### 3-2. 예정 vs 확정 — **집계 기간** (구현 시 최다 실수 구간)

**법령**: 제49조제1항 단서 — 예정신고한 과세표준·납부세액을 확정에서 **다시 신고하지 않음**.  
**실무·홈택스**: 확정 신고서 **과세대상기간은 반기 전체**이며, **이미 낸 예정세액은 (23)(24)에서 차감** (`별지 제21호` (24)란).

| 신고 | `transactionDate` 집계 구간 | (1)(10)(15)(17) bucket | (30) 산출 |
|------|----------------------------|------------------------|-----------|
| **PROVISIONAL_H1** | **1.1 ~ 3.31** 만 | 해당 3개월 거래만 | ㉰ = ㉮−㉯ |
| **FINAL_H1** | **1.1 ~ 6.30** 전체 | **6개월 전부** (1~3월 **제외하지 않음**) | ㉰ − **예정 납부분** − (24) |

**잘못된 구현 (금지)**

| 오류 | 결과 |
|------|------|
| FINAL에서 **1~3월 거래 제외** | ㉮㉯ **과소** — 홈택스와 불일치 |
| FINAL ㉮㉯에 1~6월 넣고 **예정 차감 안 함** | (30) **과대** — 사용자 과납 안내 |
| PROVISIONAL에 **4~6월 거래 포함** | 예정 **과대** |
| 예정·확정 **동일 거래를 두 번 (30)에 반영** | 이중 납부 안내 |

**앱 알고리즘 (확정)**

```text
prepare(PRELIMINARY_H1):
  rows = transactions where date in [Jan 1, Mar 31]
  buckets → ㉮, ㉯, ㉰

prepare(FINAL_H1):
  rows = transactions where date in [Jan 1, Jun 30]   // 전체
  buckets → ㉮, ㉯, ㉰
  provisionalPaidTax = PROVISIONAL_H1(FILED).finalPayableVat + assessment(24)
  finalPayableVat = ㉰ − provisionalPaidTax   // MVP: ㉱~㉹ = 0
```

### 3-3. 금액 단위·반올림 (`vat-split.util.ts` SSoT)

| 규칙 | 내용 |
|------|------|
| 단위 | **원** 정수 (`Decimal(18,0)` 저장) |
| 합계금액 → 공급가·세액 | `splitVatFromTotal`: `supply = round(total/1.1)`, `vat = total - supply` |
| 명시 `vatAmount` | `supply = total - vat`, **`supply + vat === total`** 아니면 `VAT_SUM_MISMATCH` |
| 신고서 세액란 | bucket 합계는 **거래별 `vatAmount` 합** — 합계금액에서 재역산한 값과 **1원 이내** 일치 필수 |
| ㉰·(30) | **원 단위 정수** — 소수점 금지 |

---

## 4. 매출·매입 집계 SSoT (스타트텍스)

### 4-1. 원칙

| 계층 | SSoT | 용도 |
|------|------|------|
| **신고 집계** | `TransactionRaw` + `vatStatus` + `sourceType` + `transactionDate` ∈ 신고기간 | 별지 제21호 **칸별** bucket |
| **검증** | `JournalEntry` CONFIRMED — `부가세대급금`·`부가세예수금` | 월별·기간별 **cross-check** (`closing-expense-summary`, `closing-sales-summary`) |
| **귀속 시점** | `transactionDate` (작성일·승인일·공급일 — 파서가 넣은 날짜) | `docs/17` 발생주의와 정합 |

**포함 거래**

- `status` ∈ **`ACCOUNTING_CONFIRMED`** (`docs/08` §13-1)  
- `transactionDate`가 **신고대상기간** 내  
- `vatStatus` **확정** (`null`이면 집계·READY 불가)

**제외**

- `RAW` / `NEED_REVIEW` / `USER_CONFIRMED` / `ACCOUNTING_PROCESSING`  
- `OUT_OF_SCOPE` — 신고서 **(4) 기타** 또는 **집계 제외** (해외 SaaS 등 `docs/14` §15)  
- **정산 전표만** 있는 `BANK_CSV` 출금 (비용·VAT 재발생 없음 — `docs/17` §10-1)

### 4-2. vatStatus → 신고·전표 (기존 룰 유지)

`docs/05` §11, `docs/14` §3:

| vatStatus | 매입 신고 | 전표 (매입) |
|-----------|-----------|-------------|
| `DEDUCTIBLE` | 공제 매입세액 ㉯ | 비용 + **부가세대급금** |
| `NON_DEDUCTIBLE` | **(17) 공제받지 못할 매입** (세액) | VAT **비용 포함** (대급금 없음) |
| `EXEMPT` / `ZERO_RATED` | 매입세 **0** (면세·영세) | 대급금 없음 |
| `OUT_OF_SCOPE` | 신고 제외 | 대급금 없음 |

### 4-3. 증빙(sourceType) → 별지 **매입** bucket (MVP)

| sourceType / processingKind | 별지 제21호 (MVP 매핑) | 비고 |
|-----------------------------|------------------------|------|
| `TAX_INVOICE` / `HOMETAX_EXCEL` **PURCHASE** + `AP_OCCURRENCE` | **(10) 일반매입** | 전자 세금계산서 수취분 |
| `PAPER_TAX_INVOICE` (수기) | **(10) + 전자 외** — `docs/08` §11 `vat_report_section = 전자 외 매입` | |
| `CARD_CSV` + `EXPENSE_OCCURRENCE`, `DEDUCTIBLE` | **(15) 그 밖의 공제매입세액** → 명세 **(44) 일반매입** | 홈택스는 **수령명세서 제출** 전제 (`별지 제21호` (44) 작성방법). 앱은 **금액 안내 + 「수령명세서 제출 필요」** |
| `CASH_RECEIPT` (매입) | (15) / (44) — **동일** | 업로드 타입 존재, 파이프라인 **MVP 미연결** |
| `SIMPLE_RECEIPT` | **(17) 불공제** | `docs/08` §11-2 |
| `BANK_CSV` (비용 확정) | **원칙 없음** — `docs/17` §10-1-1 | VAT 신고 집계 **제외** |

### 4-4. 매출 bucket (MVP)

| sourceType / kind | 별지 (MVP) | 구현 |
|-------------------|------------|------|
| `HOMETAX_EXCEL` / `TAX_INVOICE` **SALES** + `AR_OCCURRENCE` | **(1) 세금계산서 발급분** | ✅ |
| `CARD_CSV` 매출 | **(3) 신용카드·현금영수증 발행분** | ❌ Phase 2 |
| 현금영수증 **매출** | (3) | ❌ Phase 2 |
| 영세율 매출 | **(5)(6)** | ❌ NEED_EXPERT_REVIEW (`docs/14` §15) |

**MVP 매출 SSoT**: **전자·종이 매출 세금계산서** (`TaxInvoiceDirection.SALES`)만 **(1)** 에 집계.  
**(3)(4)** 는 **「홈택스·카드가맹 데이터 확인」** 고정 안내 (§7).

### 4-5. Cross-check (기간 합계)

```text
Σ period.outputVat  ≈  Σ journal 부가세예수금(CREDIT)   (해당 기간 transactionDate)
Σ period.inputVat   ≈  Σ journal 부가세대급금(DEBIT)     (DEDUCTIBLE만)
```

불일치 **> 1원** (반올림 허용치 설정) → `REVIEWING` 유지, `VAT_JOURNAL_MISMATCH` 사유.

### 4-6. bucket 집계 알고리즘 (구현 의사코드)

```text
function aggregateVatBuckets(corporationId, periodStart, periodEnd, exclusions):
  rows = TransactionRaw where
    corporationId
    AND status = ACCOUNTING_CONFIRMED
    AND vatStatus IS NOT NULL
    AND transactionDate BETWEEN periodStart AND periodEnd
    AND NOT isSettlementOnlyBank(row)
    AND row.id NOT IN exclusions.crossDuplicateExcludedIds

  for each row:
    if row.vatStatus == OUT_OF_SCOPE: skip
    if row.processingKind == AR_OCCURRENCE AND sales direction:
      bucket(1).supply += supply(row)
      bucket(1).vat += vat(row)
    if row.processingKind == AP_OCCURRENCE AND purchase tax invoice:
      if row.vatStatus == DEDUCTIBLE: bucket(10).vat += vat(row)
      if row.vatStatus == NON_DEDUCTIBLE: bucket(17).vat += vat(row)
    if row.sourceType == CARD_CSV AND EXPENSE_OCCURRENCE:
      if row.vatStatus == DEDUCTIBLE AND not excluded: bucket(15).vat += vat(row)
      if row.vatStatus == NON_DEDUCTIBLE: bucket(17).vat += vat(row)

  outputVat = bucket(1).vat   // MVP: (1)만 → ㉮
  inputDeductible = bucket(10).vat + bucket(15).vat - bucket(17).vat  // → ㉯ (18)
  primaryNetVat = outputVat - inputDeductible
```

**집계에 넣지 않는 것 (재확인)**

- `BANK_CSV` 단독 비용 확정 (`docs/17` §10-1-1)  
- `vatStatus == null`  
- 교차 중복 §8에서 **CARD 쪽 제외**된 id  
- 신고기간 **밖** `transactionDate` (지급일·통장일 아님)

### 4-7. 거래처(Vendor)·증빙 매칭 규칙

| 레일 | 거래처 SSoT | 금지 |
|------|-------------|------|
| **AP_OCCURRENCE** (매입 세금계산서) | `Vendor` = **공급자** 사업자번호·상호 (`ap-occurrence-ingest`) | 카드 `merchantName`으로 Vendor 대체 |
| **AR_OCCURRENCE** (매출) | `Vendor` = **공급받는자** (`ar-occurrence-ingest`) | 매입·매출 Vendor 혼용 |
| **CARD_CSV** | `merchantName` — Vendor **없어도 됨** (`EXPENSE_OCCURRENCE`) | 세금계산서 AP와 **다른 Vendor**로 중복 탐지 실패시키기 |
| **중복 탐지 D1** | `vendorId` **우선**, 없으면 `normalizeMerchantName(merchantName)` | 금액만 같고 거래처 다른 AWS 리전/표기 차이 → **WARNING** (수동 확인) |

**파서·분류 실수 방지**

- 홈택스 **매입** Excel → `TaxInvoiceDirection.PURCHASE` 필수  
- 홈택스 **매출** Excel → `TaxInvoiceDirection.SALES` 필수 — **반대로 올리면 (1)(10) 전부 틀어짐**  
- 동일 사업자번호 **매입·매출** Vendor는 **별 행** (동일 `vendorId`라도 `direction` 구분 저장 권장)

### 4-8. 회계처리 ↔ 신고 정합 (전표 실수 방지)

| 거래 | 올바른 전표 | 신고 | 흔한 실수 |
|------|-------------|------|-----------|
| 매입 세금계산서 AP | 차변 비용+**부가세대급금** / 대변 미지급금 | (10) | 통장 출금으로 **비용 재기록** → 이중·VAT_JOURNAL_MISMATCH |
| 카드 비용 | 차변 비용+대급금 / 대변 카드미지급금 | (15) | AP 있는데 카드도 확정 → §8 D1 |
| 매출 세금계산서 AR | 차변 매출채권 / 대변 매출+**부가세예수금** | (1) | **입금** 시 매출·예수금 재기록 → ㉮ 이중 |
| `NON_DEDUCTIBLE` | VAT **비용에 포함**, 대급금 **없음** | (17) | 대급금 분리 → ㉯ 과대 |
| `BANK` 카드대금 | 차변 카드미지급금 / 대변 보통예금 | **집계 제외** | 비용+보통예금으로 잡힘 → 비용·VAT 오염 |

**원칙**: 신고 집계는 **발생 전표가 달린 `TransactionRaw`**만 본다. `ApPaymentEvent`·`ArCollectionEvent`·카드대금 **정산 전표**는 VAT bucket **절대 포함 금지**.

---

## 5. 별지 제21호 ↔ 스타트텍스 MVP 매핑

### 5-1. 예정신고 (1~3월 / 7~9월) — 앱이 **안내하는** 란

| 란 | 명칭 | 스타트텍스 소스 | MVP |
|----|------|-----------------|-----|
| **(1)** | 과세 세금계산서 발급분 | `AR_OCCURRENCE`, `vatStatus` 과세, `supplyAmount` / `vatAmount` | ✅ |
| **(3)** | 카드·현금영수증 **발행**분 | — | ❌ §7 |
| **(10)** | 일반매입 | 매입 세금계산서 `DEDUCTIBLE` | ✅ |
| **(15)** | 그 밖의 공제매입세액 | `CARD_CSV` `DEDUCTIBLE` (중복 제외 후) | ✅ (수령명세서 안내) |
| **(17)** | 공제받지 못할 매입세액 | `NON_DEDUCTIBLE` **세액** 합 | ✅ |
| **(9)** | 매출세액 ㉮ | (1)~(8) — MVP는 **(1)만** | △ |
| **(18)** | 매입세액 ㉯ | (16)−(17) — MVP **(10)+(15)−(17)** | △ |
| **㉰** | 납부(환급)세액 | ㉮−㉯ (`별지` (17)란) | ✅ |
| **(30)** | 최종 납부 | ㉰ − 예정납부 − (24) … (`§3-2`) | ✅ |

**영세 (5)(6), 예정누락 (7)(13), 대손 (8), 고정자산 (12), 가산세 (29) 등** → **MVP 0 + 「해당 없음」** 또는 **NEED_EXPERT_REVIEW**.

### 5-2. 확정신고 (1~6월 / 7~12월) — 추가

| 란 | MVP |
|----|-----|
| **(24) 예정고지세액** | 사용자·고지서 입력 (예정고지 법인) |
| **예정 납부 차감** | `PROVISIONAL_*` FILED `finalPayableVat` 자동 |
| **(19)~(22) 경감·공제** | **전자신고세액공제 (57)** 등 — Phase 2 (예정신고 시 일부 공제 **확정만** — 국세청 실무해설) |
| **(7)(13) 예정신고 누락분** | 예정 **미신고** 후 확정 시 — **Phase 2** (가산세 연동) |

### 5-3. UI 안내 형식 (`docs/25` 동형)

```text
[홈택스 일반과세자 부가가치세 신고서 — 예정]

(1) 세금계산서 발급분 — 공급가액  xxx원 / 세액  xxx원
    근거: 매출 세금계산서  n건 (기간 2026-01-01~03-31)

(10) 일반매입 — 공급가액  xxx / 세액  xxx
    근거: 매입 세금계산서  n건

(17) 공제받지 못할 매입세액 — 세액  xxx
    근거: 접대비·간이영수증 등  n건  [거래 보기]

㉰ 납부(환급)세액  xxx원  ← (9)−(18)

※ (3) 카드매출·(15) 카드매입 수령명세서 등은 §7 참고
```

---

## 6. 셀프 신고 범위 및 진입 게이트 (`docs/27` 동형)

### 6-1. 철학

```text
부가세 셀프 신고값 차단 ≠ 거래 업로드·월 마감 차단
```

### 6-2. 상태

| 상태 | 의미 |
|------|------|
| `SELF_SERVE_AVAILABLE` | 이번 **VatFiling** 기간 셀프 집계·READY 가능 |
| `NEED_DATA_COMPLETION` | 기간 내 월 미마감·미확정 거래·cross-check 실패 |
| `NEED_EXPERT_REVIEW` | §6-4 범위 밖 |
| `PROVISIONAL_ASSESSMENT_ONLY` | 예정고지 대상 — **납부 안내만** (`provisionalAssessment.mode`) |

### 6-3. SELF_SERVE_AVAILABLE 조건 (AND)

1. **신고대상기간** 내 모든 **귀속월**에 대해:  
   - `expenseOccurrence` card·taxInvoice **axisReady** (`docs/22`)  
   - 해당 월 `readinessStatus === CLOSABLE` **또는** `isMonthClosed === true`  
2. 기간 내 `transactionDate` 거래 **ACCOUNTING_CONFIRMED** 100%  
3. **교차 중복** §8 — `BLOCKING` 0건 (WARNING은 확인 후 진행 가능)  
4. §6-4 게이트 통과  
5. **예정고지 전용**이 아님 (4·10월 예정 + 1.5억 미만 → `PROVISIONAL_ASSESSMENT_ONLY`)

### 6-4. NEED_EXPERT_REVIEW (진입 차단 — `docs/15`·`docs/14` 정렬)

| 조건 | 사유 |
|------|------|
| 지속적 **해외 매출**·영세율 (5)(6) | ZERO_RATED / export |
| **수출**·외화 | |
| **면세·겸업** 공통매입 안분 (54) | |
| **고정자산** (12) 대규모 매입 — MVP 한도 초과 | 임계: **공급가액 100만 원 초과** 비품 후보 (`docs/05` §8) 누적 |
| **주사업장 총괄납부·사업자단위과세** | |
| **의제매입·재고매입세액** (46)(49) | |
| **가산세·수정신고** 전제 거래 | §9-4-2 사전 게이트 |
| **간이과세 → 일반 전환** 직후 특수 기간 | 국세청 별도 안내 |

### 6-5. 예정고지 법인 (1.5억 미만) — `provisionalAssessment.mode`

**공통 (4·10월 `PROVISIONAL_ASSESSMENT_ONLY`)**

- `prepare`·별지 집계·`confirm` **없음** — 홈택스 신고서 작성 플로우 아님  
- 해당 분기(1~3월 / 7~9월) 거래 정리는 **월 마감·업로드** (`docs/22`) — 부가세 화면과 **분리**  
- 확정(7·1월)에서 **(24) 예정고지세액** 입력 — 4·10월에 납부한 고지분 차감

**`provisionalAssessment.mode` (API·eligibility)**

| mode | 의미 | 앱 UI |
|------|------|--------|
| `PAY` | 고지·납부 필요 (추정 ≥ 50만) | 납부 기한·고지서 확인·참고 추정액 |
| `WAIVED` | 50만 미만 등 **징수 제외** 가능 | 「이번엔 납부 없음」+ 다음 확정 안내 |
| `UNKNOWN` | 직전 확정 FILED 없음·자료 미비 | 고지서·세무사 확인 |

**추정 규칙 (힌트만 — SSoT는 국세청·우편 고지서)**

```text
직전 확정 VatFiling(FILED).finalPayableVat
  → priorPaid = max(0, finalPayableVat)
  → suggestedNoticeTax = round(priorPaid × 50%)
  → priorPaid = 0 또는 suggestedNoticeTax < 500,000 → WAIVED
  → 그 외 → PAY
```

**직전 확정 매핑**

| 예정 `kind` | 직전 확정 |
|-------------|-----------|
| `PROVISIONAL_H1` (4월) | 전년도 `FINAL_H2` (7~12월) |
| `PROVISIONAL_H2` (10월) | 당해 `FINAL_H1` (1~6월) |

#### §6-5-1. KWCC 실무 사례 (검증 픽스처)

| 시점 | mode | 근거 |
|------|------|------|
| **2024.4** 1기 예정 | `PAY` | 직전(2023.2기) 납부 **1,742,000** × 50% = **871,000** 납부 (4/25) |
| **2024.10** 2기 예정 | `WAIVED` | 직전(2024.1기 확정) **환급 -533,874** → 고지 50만 미만 **징수 제외** |
| 4월·10월 엑셀/zip | — | 세무사 **장부용** (확정 7월·1월 대비). 예정 납부액 산정과 **무관** |

- **7·1월 확정**: 일반 집계 + **(4) 기타** + **(24) 입력** + `FINAL_H1`/`FINAL_H2` 전체 과세기간

---

## 7. 매출 채널 — MVP vs Phase 2 (추측 없음)

### 7-1. MVP에 **포함** (코드·문서 근거 있음)

| 채널 | 근거 |
|------|------|
| **매출 세금계산서** (전자·홈택스) | `AR_OCCURRENCE`, `ar-occurrence-ingest`, `closing-sales-summary` |
| **매입 세금계산서** | `AP_OCCURRENCE` |
| **법인카드 매입** | `CARD_CSV`, `EXPENSE_OCCURRENCE` |
| **종이 세금계산서·간이영수증** | `UploadType` 존재, `docs/08` §11 |

### 7-2. MVP에 **미포함** — 홈택스·합계표에서 **사용자가 직접** (1)(3)(4) 확인

| 채널 | 별지 | 이유 |
|------|------|------|
| **신용카드 매출전표 발행분** | (3) | 매출 CARD 파서·업로드 **없음** |
| **현금영수증 매출** | (3) | 동일 |
| **기타 정규영수증 외 매출** | (4) | |
| **영세율 매출** | (5)(6) | `docs/14` §15 최소 범위 |

**고정 UI 문구 (MVP)**

```text
B2C·카드·현금영수증 매출은 홈택스 「매출세액 (3) 신용카드·현금영수증 발행분」에서
국세청 자료를 확인해 (1)과 합산해 주세요.
앱 (1)란은 세금계산서 매출만 반영합니다.
```

### 7-3. Phase 2 (별도 설계)

- 홈택스 **매출 합계표** / 카드매출 **다운로드** 대조 (`FilingValidationSummary` 확장)  
- `(3)` 자동 집계  
- **수령명세서 (9)** 전산 제출 연동 여부 검토

---

## 8. 교차 증빙 중복 (실무·법령)

### 8-1. 문제 정의

**동일 재화·용역 공급**에 대해 **매입세액을 두 번 공제**하면 국세청 **전자세금계산서·카드 자료 대사**에서 적발 (국세청 보도·실무 사례 — 삼일회계법인 「동일거래 세금계산서·카드 중복공제」 등).

**실무 원칙** (세무사 상담·국세청 검증 사례에서 공통):

- **세금계산서 + 카드전표**를 같이 받은 경우 → **매입세액 공제는 하나만** (통상 **세금계산서 (10)** 우선).  
- 카드 결제분은 **지급(정산)** 이며, **매입세액 중복 공제 대상 아님**.

**법령 배경**

- 공급 시 **신용카드매출전표 등 발급**과 **세금계산서** 관계: `부가가치세법` **제33조·제37조·제46조** (카드 발급분 세금계산서 발급 면제·카드 매입세액 공제 요건).  
- **이중 공제** 자체 조문보다 **매입세액 공제는 1공급 1회** 실무·검증이 SSoT.

### 8-2. 스타트텍스에서의 중복 시나리오

| # | 시나리오 | 회계 | VAT 위험 |
|---|----------|------|----------|
| **D1** | 같은 지출 — **매입 세금계산서** + **카드 CSV** 각각 업로드·확정 | AP + 카드 비용 **이중** | **(10)+(15) 이중** |
| **D2** | 세금계산서 AP 후 **통장 지급** — 정상 | 발생 1회 + 상계 | 없음 |
| **D3** | 카드만 — 세금계산서 없음 | 카드 비용 1회 | **(15)/(44)만** — 수령명세서 안내 |
| **D4** | **CHECK 카드** + BANK 중복 | `docs/20` 중복 제외 | 설계대로 1회 |

### 8-3. 탐지 규칙 (MVP — 보수적)

**후보 (VAT_DUPLICATE_CANDIDATE)** — 아래 **모두** 만족:

1. 동일 `corporationId`  
2. `transactionDate` **±7일** 이내  
3. 동일 `vendorId` **또는** `merchantName` 정규화 일치  
4. `supplyAmount` (또는 `amount` VAT 분리 후 공급가) **±1% 또는 ±1,000원** 이내  
5. 한쪽: `processingKind === AP_OCCURRENCE` + `TAX_INVOICE|HOMETAX_EXCEL`  
6. 다른 쪽: `processingKind === EXPENSE_OCCURRENCE` + `CARD_CSV`  
7. 양쪽 모두 `vatStatus === DEDUCTIBLE`

**집계 시 처리 (확정)**

```text
IF D1 confirmed by user OR auto-linked:
  VAT 집계 → (10) 세금계산서 분만 포함
  CARD 분 → 집계 제외 (회계는 docs/21 AP+카드대금 정산으로 수렴 권장)
```

**사용자 UX**

- 신고 **REVIEWING** 단계 **「중복 의심 n건」** — **세금계산서 쪽 유지 / 카드 쪽 제외** 원클릭 (기본 권장)  
- 미해결 **BLOCKING** → `READY_TO_FILE` 불가 (`docs/09` §9-2 동형)

### 8-4. 파일 단위 중복 vs 교차 중복

- **파일 중복**: `DuplicateUploadDetector` — **동일 파일 재업로드** (기존)  
- **교차 중복 (본 절)**: **다른 sourceType** — **별도 서비스** `VatCrossProofDuplicateService` (신규)

---

## 9. 신고 플로우·게이트 (`docs/03` §4 보완)

### 9-1. 상태

```text
NOT_STARTED → REVIEWING → READY_TO_FILE → FILED
```

| 상태 | 조건 |
|------|------|
| `REVIEWING` | 집계 생성 + 중복·cross-check·기간 게이트 표시 |
| `READY_TO_FILE` | 사용자 **「신고값 확인」** + BLOCKING 0 |
| `FILED` | 사용자 **「신고 완료」** — 해당 **VatFiling** 잠금 (`docs/25` FILED=마감 동형) |

### 9-2. FILED 후 reopen·잠금

| 상황 | 정책 | 에러 코드 |
|------|------|-----------|
| **예정** `FILED` 후 같은 기간 **월 마감 reopen** | **7·1월 확정** 집계에 영향 — 경고 후 사용자 판단 | `VAT_REOPEN_PROVISIONAL` (409) |
| **확정** `FILED` 후 같은 기간 **월 마감 reopen** | **수정신고** 영역 — 셀프 불가 | `VAT_NEED_EXPERT_REVIEW` (409) |
| **확정** `FILED` 후 `prepare`·`confirm`·`filed` 재호출 | 동일 `VatFiling` 재신고 불가 | `VAT_ALREADY_FILED` (409) |

- 구현: `vat-filing-guard.util` — `assertMonthReopenNotBlockedByFiledVat` (`payroll-reopen-guard` 동형)  
- **수정신고 셀프 플로우·가산세 (29)** — MVP **미구현** → §9-4

### 9-3. 월 할일과의 관계

- **원천세·할일3**와 **독립** (`docs/22`, `docs/29`)  
- 부가세 게이트는 **신고대상기간 ⊂ 귀속월들**의 **마감 완료**만 요구 — **급여 FILED 필수 아님**

### 9-4. 수정신고 v1 — `NEED_EXPERT_REVIEW` (문서 확정 · 셀프 플로우 없음)

> **30-6a (로드맵 6단계)** — 본 절만 확정. `VatFilingKind.AMENDED_*`·수정신고 `prepare`·(29) 자동 산출은 **Phase 2**.

#### 9-4-1. 정의·범위

| 용어 | StartTex MVP |
|------|----------------|
| **최초 신고** | 사용자가 홈택스 제출 후 앱에서 `FILED` 처리한 `FINAL_H1` / `FINAL_H2` |
| **수정신고** | 국세청에 **이미 제출한** 확정 신고서를 정정·추가 제출 (`부가가치세법` 신고·납부 일반 구조) |
| **경정청구** | 납세자 불복·환급 청구 등 **별도 절차** | ❌ MVP 범위 밖 |

```text
수정신고 v1 = 「확정 FILED 이후 장부·신고값을 앱에서 다시 열지 않는다」+ 전문가 안내
```

- 앱은 **수정신고서 작성·제출 대행**을 하지 않는다 (`docs/01` §1 동형).  
- **예정고지** (`PROVISIONAL_*`) 는 별지 집계가 없으므로 「수정신고」가 아니라 **고지서·확정 (24) 반영** 흐름 (§6-5).

#### 9-4-2. 사전 vs 사후 — 두 축

| 축 | 시점 | eligibility | MVP |
|----|------|-------------|-----|
| **사전** | **최초 신고 전** | §6-4 — 영세·의제매입·**가산세 전제 거래** 등 | `NEED_EXPERT_REVIEW` → `prepare` 차단 (`vat-confirm-guard`) |
| **사후** | **확정 `FILED` 후** | 장부·거래 변경 필요 | 월 reopen **차단** + 수정신고 **셀프 없음** (본 절) |

**사전 게이트 예 (§6-4, 자동·선언 혼합 — Phase 2 보강)**

- 영세율·수출 (5)(6)  
- 면세·겸업 공통매입 (54)  
- 의제매입·재고매입 (46)(49)  
- **이미 가산세 (29)가 예상되는** 누락·지연 제출 등 — 사용자·세무사가 수정신고 전제로 판단한 경우

**사후 정책 (v1 구현됨)**

- `FINAL_H1` / `FINAL_H2` + `status === FILED` 인 `VatFiling`의 **과세기간에 걸친 귀속월** → `assertMonthReopenNotBlockedByFiledVat` → `VAT_NEED_EXPERT_REVIEW`  
- 동일 `VatFiling`에 대해 `prepare` / `confirm` / `filed` → `VAT_ALREADY_FILED`

#### 9-4-3. 예정 FILED vs 확정 FILED (혼동 방지)

| 종류 | `FILED` 의미 | reopen | 수정신고 |
|------|--------------|--------|----------|
| `PROVISIONAL_H1/H2` | 예정고지·납부 안내 완료 (별지 없음) | `VAT_REOPEN_PROVISIONAL` — **경고** (차단 아님) | 해당 없음 — **확정**에서 (24) 반영 |
| `FINAL_H1/H2` | 홈택스 확정 신고 완료 | `VAT_NEED_EXPERT_REVIEW` — **차단** | **세무 전문가** + 홈택스 수정신고 |

#### 9-4-4. eligibility · API · 에러 (v1)

**`VatEligibilityStatus`**

| 상태 | 수정신고 맥락 |
|------|----------------|
| `NEED_EXPERT_REVIEW` | §6-4 사전 게이트 **또는** (향후) 사용자 「수정신고 필요」 선언 |
| `SELF_SERVE_AVAILABLE` | 해당 시즌 **최초** 확정 신고만 — `FILED` 건은 eligibility 재평가 대상 아님 |

**에러 코드 (§11 보완)**

| code | HTTP | 트리거 |
|------|------|--------|
| `VAT_NEED_EXPERT_REVIEW` | 409 | 확정 `FILED` 기간 **월 마감 reopen** |
| `VAT_REOPEN_PROVISIONAL` | 409 | 예정 `FILED` 기간 월 reopen (경고) |
| `VAT_ALREADY_FILED` | 409 | `FILED` 건에 `prepare`·`confirm`·`filed` |
| `VAT_NEED_EXPERT_REVIEW` | 403 | `confirm` 시 eligibility `NEED_EXPERT_REVIEW` (§6-4) |

> 동일 코드명 `VAT_NEED_EXPERT_REVIEW` — HTTP는 **reopen(409)** vs **confirm 게이트(403)** 로 구분. 클라이언트는 `message`·`filingKey` 메타로 분기.

**MVP에 없는 API (Phase 2 설계만)**

```text
POST /vat/filings/:id/amend          — 수정신고용 자식 VatFiling 생성
GET  /vat/filings/:id/amendments     — 최초·수정 이력
```

#### 9-4-5. UX (`docs/27` §6-2 동형 — **문서**. 모바일 팝업은 Phase 2)

##### A. 확정 `FILED` 후 월 마감 reopen 시도 (v1 백엔드 구현됨)

**에러 메시지 (SSoT)** — `vat-filing-guard.util`:

> 확정 부가세 신고가 완료된 기간의 월 마감은 취소할 수 없습니다. 수정신고는 세무 전문가와 상담해 주세요.

**모바일 (권장, 미구현)**

- 월 마감 화면 `ErrorBanner`에 위 문구 표시  
- (선택) 「자료보내기」→ 거래·전표 CSV (`docs/16` NEED_EXPERT_REVIEW 시 자료 유지 원칙)

##### B. `/filing/vat` — 이미 `FILED` (홈 `COMPLETED`)

- **읽기 전용** 요약·`hometaxPayload` 스냅샷 표시 (현행)  
- `prepare` / 「신고값 확인」 / 「신고 완료」 **비활성**  
- 하단 고정 문구 (권장):

```text
이미 신고 완료된 기간입니다. 세금계산서·장부를 고쳐야 한다면
수정신고가 필요할 수 있습니다. 앱에서는 수정신고 신고값을 제공하지 않습니다.
세무사·세무 전문가에게 문의해 주세요.
```

##### C. §6-4 사전 `NEED_EXPERT_REVIEW` — 최초 신고 진입

**팝업 제목:** 부가세 셀프 신고를 진행할 수 없습니다

**본문 (예):**

> 이번 신고는 앱이 지원하는 범위를 벗어납니다.  
> 홈택스 신고값을 앱에서 확정해 드리지 않습니다.  
> 세무사·세무 전문가의 도움을 받아 주세요.

**버튼:** 확인 → 홈 복귀 · (선택) 자료 보기

##### D. FILED 후에도 허용 (`docs/16` 정렬)

| 항목 | 허용 |
|------|------|
| 거래·증빙 **업로드** (미래 확정 대비) | ✅ — 단, 해당 월이 확정 FILED 기간이면 **reopen·수정 확정**은 §9-4-2 |
| 다른 시즌 부가세·원천세 카드 | ✅ |
| `FILED` 건 summary **조회** | ✅ |
| 수정신고용 **신고값 재산출** | ❌ |

#### 9-4-6. KWCC 실무 사례 — 2024 제1기 확정 수정신고 (검증 픽스처)

`backend/src/vat/fixtures/kwcc-2024-h1-fixture.json` `sourceDocuments` — **최초 vs 수정**만 문서화 (수정신고 엔진 미구현).

| 구분 | ㉯ `(10)+(11)+(15)…` | ㉰ | (30) `finalPayableVat` | 비고 |
|------|----------------------|-----|------------------------|------|
| **최초 신고** | 1,034,497 | 337,126 | **-533,874** (환급) | (4) 기타매출·예정 (24) 반영 후 |
| **수정신고** | 1,005,997 (**-28,500**) | 365,626 (**+28,500**) | (픽스처에 (30) 미기재) | (10) 일반매입 세액 감소 |
| **차이** | (10) VAT **28,500** 감소 | ㉰ 동일 증가 | 환급 축소 방향 | `penaltyVat` **3,250** (가산세) |

```text
원인(실무): 매입 세금계산서 분류·공제 여부 정정 → (10)만 변경된 전형적 수정신고
앱 MVP: (29) 가산세·수정 차수·원인 코드 없음 → NEED_EXPERT_REVIEW 고정
```

단위 테스트: `vat-kwcc-2024-h1.fixture.spec.ts` 「수정신고 — (10) VAT 28,500 감소」.

#### 9-4-7. Phase 2 (참고 — 구현 금지 until §14 통과)

| 항목 | 제안 |
|------|------|
| 데이터 | `parentFilingId` · `amendmentSequence` · `VatFilingKind.AMENDED_FINAL_H1` 등 |
| 집계 | 최초 `FILED` 스냅샷 대비 **delta** bucket 표시 |
| (29) | 가산세 룰 엔진 또는 **수동 입력 + 전문가 검토** |
| UX | 「수정신고 시작」→ 새 `VatFiling` row → 별도 `prepare` 플로우 |
| 출시 게이트 | KWCC 수정신고 픽스처 **0원 차이** + 최초 신고와 **독립** 회귀 |

#### 9-4-8. v1 체크리스트

- [x] `assertMonthReopenNotBlockedByFiledVat` — 확정 FILED → `VAT_NEED_EXPERT_REVIEW`  
- [x] `assertVatMarkFiledReady` / `assertVatConfirmReady` — `FILED` 재신고 차단  
- [x] KWCC 수정신고 **픽스처·단위 테스트** (산술만, 엔진 없음)  
- [ ] `/filing/vat` FILED 읽기 전용 + §9-4-5-B 문구 (모바일)  
- [ ] 월 마감 reopen 에러 UX (§9-4-5-A)  
- [ ] §6-4 사전 게이트 팝업 (§9-4-5-C)  
- [ ] `POST …/amend` 등 Phase 2 API — **의도적 미구현**

---

## 10. 데이터 모델 (Prisma — **미구현**, 설계안)

```prisma
enum VatFilingKind {
  PROVISIONAL_H1   // 1~3
  FINAL_H1         // 1~6
  PROVISIONAL_H2   // 7~9
  FINAL_H2         // 7~12
}

enum VatFilingStatus {
  NOT_STARTED
  REVIEWING
  READY_TO_FILE
  FILED
}

model VatFiling {
  id                    String           @id @default(cuid())
  corporationId         String
  kind                  VatFilingKind
  periodStart           DateTime         @db.Date
  periodEnd             DateTime         @db.Date
  dueDate               DateTime         @db.Date
  status                VatFilingStatus  @default(NOT_STARTED)

  // 별지 제21호 집계 (원 단위)
  salesTaxInvoiceSupply Decimal          @db.Decimal(18, 0)
  salesTaxInvoiceVat    Decimal          @db.Decimal(18, 0)
  outputVatTotal        Decimal          @db.Decimal(18, 0)  // ㉮

  purchaseInvoiceVat    Decimal          @db.Decimal(18, 0)  // (10) 세액
  purchaseCardVat       Decimal          @db.Decimal(18, 0)  // (15) 세액 — 중복 제외 후
  nonDeductibleVat      Decimal          @db.Decimal(18, 0)  // (17)
  inputVatDeductible    Decimal          @db.Decimal(18, 0)  // ㉯

  primaryNetVat         Decimal          @db.Decimal(18, 0)  // ㉰
  provisionalPaidTax    Decimal          @default(0)         // 예정·(24)
  finalPayableVat       Decimal          @db.Decimal(18, 0)  // (30) MVP

  hometaxPayload        Json?            // 칸별 안내 스냅샷
  filedAt               DateTime?
  receiptNumber         String?

  @@unique([corporationId, kind, periodStart])
}
```

`VatFilingLine` (거래 drill-down) — Phase 1b.

---

## 11. API 계약 (초안 — `docs/24` 동형)

| Method | Path | 역할 |
|--------|------|------|
| `GET` | `/vat/filings/current` | 이번 신고 시즌 해당 `VatFiling` + eligibility |
| `GET` | `/vat/filings/:id/summary` | 별지 칸별 집계 + drill-down ids |
| `POST` | `/vat/filings/:id/prepare` | 기간 재집계 → `REVIEWING` |
| `POST` | `/vat/filings/:id/confirm` | → `READY_TO_FILE` |
| `POST` | `/vat/filings/:id/filed` | → `FILED` |
| `GET` | `/vat/filings/:id/duplicates` | §8 후보 목록 |

**에러 코드 (추가)**

| code | HTTP | 의미 |
|------|------|------|
| `VAT_PERIOD_MONTH_NOT_CLOSED` | 422 | 기간 내 월 마감 미완 |
| `VAT_UNCONFIRMED_TRANSACTIONS` | 422 | 미확정 거래 |
| `VAT_JOURNAL_MISMATCH` | 422 | 전표 cross-check 실패 |
| `VAT_CROSS_DUPLICATE_BLOCKING` | 422 | §8 미해결 |
| `VAT_PROVISIONAL_ASSESSMENT_ONLY` | 200 | 예정고지 — 집계 없음 |
| `VAT_NEED_EXPERT_REVIEW` | 403 / 409 | §6-4 · §9-4 reopen |
| `VAT_REOPEN_PROVISIONAL` | 409 | §9-2 예정 FILED reopen |
| `VAT_ALREADY_FILED` | 409 | §9-2 · §9-4 재신고 차단 |

---

## 12. 현재 구현 상태 (2026-06-02 코드 기준)

| 영역 | 상태 |
|------|------|
| `TransactionRaw.vatStatus` / `vatAmount` | ✅ |
| 매입·매출 전표 (`부가세대급금`/`부가세예수금`) | ✅ `journal-entry.builder.ts` |
| 월별 `vatInputTotal` / `vatOutputTotal` | ✅ `GET /closing/monthly-summary` |
| 매출 AR / 매입 AP | ✅ Phase E, D |
| `VatFiling` / vat 모듈 | ✅ Phase 30-2~7 |
| `VatAggregationService` / bucket (1)(10)(15)(17) | ✅ Phase 30-3 |
| `GET /vat/filings/:id/summary` + hometaxPayload drill-down | ✅ Phase 30-5 |
| 교차 중복 탐지 | ✅ Phase 30-4 (`VatCrossProofDuplicateService`) |
| `/filing/vat` UI | ✅ Phase 30-6 (prepare → summary → confirm) |
| `POST filed` + reopen guard | ✅ Phase 30-7 (§9-2) |
| 수정신고 v1 (§9-4) — 가드·문서 | ✅ 가드 · △ UX 문구 |
| 홈택스 칸별 UI | △ 앱 `VatHometaxReadyCard` — PPT 대조 `docs/31` |
| `FilingValidationSummary` (부가세 PDF) | △ 스키마만 |

---

## 13. 구현 Phase (권장 순서)

```text
30-1  docs/30 확정 (설계 SSoT · §0~§15)                    ← 단계 A
30-2  Prisma VatFiling + eligibility (§6, §2-5)
30-3  VatAggregationService — §3-2 기간·§4-6 bucket
30-4  VatCrossProofDuplicateService (§8) + §4-7 Vendor
30-5  GET summary + hometaxPayload (§5-3)
30-6  Mobile /filing/vat — REVIEWING → READY
30-7  FILED + reopen guard (§9-2)
30-6a 수정신고 v1 문서화 (§9-4) — 셀프 플로우 없음        ← 로드맵 6단계
30-8  단위·통합 테스트 — §15 체크리스트 전항
30-9  §15 대조 검증 (2024·2025 실제 신고서)                 ← 단계 C
30-10 enabled: true + §15 회귀 고정                          ← 단계 D
30-11 Phase 2: (3) 매출·수령명세서 (§7-3)
```

**30-8 완료 전 `enabled: true` 금지.**

---

## 14. 출시 완료 기준 — 실제 신고자료 대조 (`docs/23` §「출시 가능 완료」 동형)

### 14-1. 정의

> **부가세 신고 엔진 출시 완료** = 타겟 법인(제품 개발 기준 회사)의 **실제 부가세 신고 완료 자료** 및 **홈택스 별지 제21호**와 앱 산출값이 **§14-3 범위 내 0원 차이**.

**구조 구현(단계 B)만으로 출시·enabled 불가.**

### 14-2. 검증 픽스처 — 최소 범위

| 연도 | 신고 건 | 필수 여부 |
|------|---------|-----------|
| **2024** | 해당 법인이 **실제 신고한** 예정·확정 각각 | **필수** (해당 없는 종류는 「N/A」 문서화) |
| **2025** | 동일 | **필수** |

**입력 자료 (보관 위치 — 구현 시 확정)**

- 홈택스 **PDF 또는 전자신고 출력** 별지 제21호 (1면 핵심란)  
- 당시 **매입·매출 세금계산서 합계표** (교차 검증용)  
- **예정고지 고지서** (해당 시)  
- 동일 기간 StartTax에 재업로드한 거래·전표 스냅샷 (또는 마이그레이션 DB)

### 14-3. 칸별 대조 — MVP 앱 책임 범위

| 별지 란 | 대조 | 불일치 시 |
|---------|------|-----------|
| **(1)** 공급가·세액 | **0원** | 출시 불가 |
| **(10)** 매입 세액 | **0원** | 출시 불가 |
| **(15)** 카드 등 (앱 집계분) | **0원** | 출시 불가 |
| **(17)** 불공제 세액 | **0원** | 출시 불가 |
| **(24)** 예정고지 | 사용자 입력값 = 고지서 | 수동 필드 — 스크립트 제외 가능 |
| **㉰** | **0원** | 출시 불가 |
| **(30)** | **0원** (MVP: ㉱~㉹=0 가정) | 출시 불가 |
| **(3)(4)(5)(6)** 매출 | **대조 제외** | §7 — 홈택스·사용자 확인. 앱 0 고정 + 안내 문구 |

**허용 오차**: **0원** (원 단위 정수). 1원이라도 차이 → `VAT_RECONCILIATION_FAILED` — 원인 분류 후 수정.

### 14-4. 대조 절차 (출시 게이트)

```text
1. 픽스처 연도·VatFilingKind별 기간 거래 DB 적재 (또는 스냅샷 복원)
2. VatAggregationService.prepare(kind)
3. hometaxPayload (1)(10)(15)(17)㉰(30) vs 실제 신고서 PDF 추출값
4. journal cross-check (§4-5) 동시 통과
5. cross-duplicate BLOCKING 0
6. 결과를 backend/scripts/verify-vat-reconciliation.mjs 로 CI 고정
```

### 14-5. 출시 전 체크리스트 (요약)

- [ ] 2024·2025 각 **PROVISIONAL_H1/H2**, **FINAL_H1/H2** 해당 건 대조 통과  
- [ ] §15 **금지 패턴** 회귀 테스트 전항 green  
- [ ] `VAT_JOURNAL_MISMATCH` 테스트 케이스 ≥1  
- [ ] D1 중복 시나리오 (세금계산서+카드) E2E ≥1  
- [ ] FINAL_H1 **6개월 집계 + 예정 차감** 단위 테스트 ≥1  
- [ ] `filingObligations.vat.enabled = true` 는 **위 전부 후**

---

## 15. 실무 오류 방지 — 구현·리뷰·테스트 필수

구현자는 **PR·코드리뷰·테스트**에서 아래를 **전항** 확인한다. 하나라도 해당 시 **신고값 신뢰 불가**.

### 15-1. 계산·집계

| ID | 금지 | 올바른 처리 |
|----|------|-------------|
| **C1** | 합계금액을 공급가로 신고 | `splitVatFromTotal` — 공급가·세액 분리 |
| **C2** | `NON_DEDUCTIBLE`을 (10)(15)에 포함 | **(17)만** |
| **C3** | `EXEMPT`/`ZERO_RATED` 매입을 ㉯에 포함 | 집계 **skip** |
| **C4** | FINAL에서 1~3월 거래 **제외** | §3-2 — **6개월 전부** 후 예정 **차감** |
| **C5** | PROVISIONAL에 4월 이후 거래 포함 | `periodEnd` **엄수** |
| **C6** | ㉰ ≠ ㉮−㉯ (1원 초과) | bucket 합 재계산 |
| **C7** | 전표 `부가세대급금` 합으로 ㉯ 산출 | **거래 SSoT** — 전표는 검증만 |

### 15-2. 거래처·증빙

| ID | 금지 | 올바른 처리 |
|----|------|-------------|
| **V1** | 매입·매출 세금계산서 **direction** 뒤바뀜 | 업로드 DTO·파서 검증 |
| **V2** | AP 없이 세금계산서 금액만 카드에 중복 | §8 D1 탐지 |
| **V3** | 다른 Vendor인데 금액만 같아 자동 제외 | **사용자 확인** (WARNING) |
| **V4** | `merchantName` 공백·특수문자만 다른 동일 거래 미탐지 | `normalizeMerchantName` 공유 |

### 15-3. 회계·레일

| ID | 금지 | 올바른 처리 |
|----|------|-------------|
| **A1** | 통장 출금 = 비용 + VAT 발생 | `docs/17` §10-1-1 — 정산 레일 |
| **A2** | 입금 = 매출 + 예수금 | AR **수금** — `settlement-journal` |
| **A3** | 세금계산서 AP + 카드 비용 **동시 확정** (D1) | 카드 쪽 제외 또는 AP만 |
| **A4** | 정산 이벤트를 `TransactionRaw` VAT 집계에 포함 | **발생 거래 id만** |
| **A5** | `vatStatus null`인 채 ACCOUNTING_CONFIRMED | 확정 전 `resolveVatForAccountLine` 필수 |

### 15-4. 신고·상태

| ID | 금지 | 올바른 처리 |
|----|------|-------------|
| **F1** | `Q2` 등 분기 키로 DB 저장 | `VatFilingKind` §2-5 |
| **F2** | 원천세 FILED = 부가세 준비 완료 | **독립** VatFiling |
| **F3** | 미마감 월 포함 기간 READY | §6-3 |
| **F4** | FILED 후 거래 수정 무경고 | §9-2 · §9-4 reopen guard |
| **F5** | (3) 매출을 앱이 0인데 ㉮에 합산 | MVP — **(1)만** ㉮ |
| **F6** | 확정 FILED 후 앱에서 수정신고 `prepare` | §9-4 — `VAT_ALREADY_FILED` / 전문가 안내 |

### 15-5. 테스트 필수 시나리오 (최소)

| # | 시나리오 | 검증 |
|---|----------|------|
| T-VAT01 | 매입 세금계산서 only → (10) | ㉯·전표 일치 |
| T-VAT02 | 카드 only → (15) | 수령명세서 안내 노출 |
| T-VAT03 | D1 세금계산서+카드 | (10)만, BLOCKING 해소 후 READY |
| T-VAT04 | PROVISIONAL_H1 1~3월 | period 경계 |
| T-VAT05 | FINAL_H1 1~6월 + 예정 차감 | (30) = ㉰ − 예정납부 |
| T-VAT06 | NON_DEDUCTIBLE 접대비 | (17), 대급금 없음 |
| T-VAT07 | AR 매출 + 수금 | ㉮ 1회만 |
| T-VAT08 | §15 픽스처 1건 | PDF vs payload 0원 |
| T-VAT09 | KWCC 수정신고 (10) delta | §9-4-6 — 28,500 (엔진 없이 산술) |

---

## 16. 변경 이력

| 날짜 | 내용 |
|------|------|
| 2026-06-02 | 초안 — 국세청·법령·별지 제21호·코드 대조 |
| 2026-06-02 | 확정 — §0 완료단계·§3-2 예정/확정 집계·§4-6~8·§14 출시대조·§15 실무오류방지·§2-5 VatFiling 식별자 |
| 2026-06-02 | §6-5 예정고지 `provisionalAssessment.mode` (PAY/WAIVED/UNKNOWN) + KWCC 4·10월 |
| 2026-06-02 | §9-4 수정신고 v1 — FILED 후 NEED_EXPERT_REVIEW·KWCC 수정 픽스처·Phase 2 경계 |

---

*확정: 설계≠출시 · 대조=출시게이트 · 법인 4회 · FINAL=전기간집계+예정차감 · 거래SSoT · 별지21호 칸 · D1 · 제출=사용자.*
