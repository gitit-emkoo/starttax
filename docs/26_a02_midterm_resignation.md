# 26. A02 중도퇴사 — 홈택스 매핑 · 계산 · 구현 SSoT

> **상태**: 2026-06-02 — `tex.pptx`·국세청 별지 제21호·실무 예시 대조 후 확정.  
> **관련**: `docs/25` (A01·홈택스 흐름), `docs/23` (급여·원천세 MVP), `docs/24` (API).  
> **목적**: 매월 신고자의 **A02 중도퇴사** 행을 추측 없이 **법·서식·계산** 기준으로 앱에 연결.

---

## 0. 핵심 (실무·PPT·국세청 공통)

| # | 확정 |
|---|------|
| 1 | **A01(간이세액)** = 귀속월 **전체** 근로자(퇴사자 포함)의 **당월** 총지급·당월 간이세액표 원천징수 |
| 2 | **A02(중도퇴사)** = **이번 귀속월에 퇴사한** 상용직만 — **YTD 총지급(5)** + **정산 조정 징수세액(6)** |
| 3 | A01·A02에 퇴사자 금액이 **겉으로 중복**되는 것은 **정상** — A02가 A01에 반영된 세액을 **정산·조정** |
| 4 | A02 (6) **환급(음수)** 가능 → A10 가감·(9) 당월조정환급·(15) 일반환급과 연계 (Phase C-2) |
| 5 | **간이세액표 월별 계산 ≠ 중도퇴사 정산** — 정산은 **연말정산 약식**(공제신고서 미제출) 경로 |

**근거**

- 국세청 「원천징수이행상황신고서」 별지 제21호 작성방법 — A01/A02 인원·가감계
- 국세청 FAQ(세정일보): 중도퇴직 시 퇴직월 급여 지급 때 연말정산, 공제신고서 미제출 시 **근로소득공제·본인 기본공제·표준세액공제·근로소득세액공제**만 반영
- 실무 예시(네이버 블로그 suisho00103): 매월신고 A02 (5)=올해 과세+신고비과세 YTD, (6)=결정세액−기납부(음수=환급)
- findsemusa 세무 상담: A01은 퇴사 미고려 간이세액, A02는 퇴사 이벤트로 A01 세액 조정

---

## 1. 대상자 — 누가 A02인가

```text
Employee.terminatedAt 이 귀속월 [1일, 말일] 안에 있음
AND 해당 월 급여 스냅샷이 존재·확정 대상
```

| 케이스 | A01 | A02 |
|--------|-----|-----|
| 계속 근무 | 당월 급여·세액 | 0 |
| **이번 달 퇴사** | 당월 급여·세액 **포함** | YTD + 정산 조정 |
| 전월 퇴사·이번 달 없음 | — | — |

**입사월**: YTD는 **입사월~퇴사월** 확정 스냅샷 합(1월 입사가 아니면 1월~ 빈 달 없음).

**퇴사 UX (3번 setup)**: 직원 카드 **「퇴사 처리」토글** → 모달에서 **퇴사일(필수)** · 저장 → `from=withholding` Alert → 홈 → 1번 재진입 A02 반영.

**퇴사한 직원 섹션**: 퇴사일 귀속월 FILED → `setupSection: RESIGNED`. setup 메인에는 **「퇴사 직원 보기 ›」** 만, 탭 시 `/payroll/setup/resigned` 에 조회 카드. **직원 추가**는 활성 카드 아래·게이트 위.

---

## 2. 홈택스 열 매핑 (A02)

| 홈택스 | 의미 | 스타트텍스 소스 |
|--------|------|-----------------|
| **(4) 인원** | 이번 귀속월 퇴사 상용직 수 | `hometaxBlocks.a02.employeeCount` |
| **(5) 총지급액** | 퇴사자별 **YTD** `Σ grossSalary` (과세+신고비과세) | `a02.totalGross` |
| **(6) 징수세액** | `Σ(결정세액 − 기납부)` — **음수=환급** | `a02.withholdingTax` |
| **(10) 납부세액** | (6)+(8)−(9), 가산·환급 없으면 (6)과 동일 | UI 동일 규칙 |
| 지방세 | 결정 지방세 − 기납부 지방세 | `a02.localTax` (별도·위택스) |

**A01**은 `docs/25` §2 그대로 — **당월 전체** 합계(`WithholdingTaxFiling` 기존 필드 = A01 블록).

---

## 3. 계산 — 두 엔진 (혼동 금지)

### 3-1. A01 — 월별 간이세액 (기존)

`calculateSimplifiedWithholdingTax(taxableSalary, family, children, year)`  
→ `docs/23` · `simplified-tax-calculator.ts`

### 3-2. A02 — 중도퇴사 약식 연말정산 (신규)

**입력 (퇴사자 1명)**

| 필드 | 출처 |
|------|------|
| `ytdTaxableSalary` | 입사~퇴사월 **확정** 스냅샷 `taxableSalary` 합 |
| `ytdWithholdingTax` | 동 기간 `withholdingTax` 합 (기납부) |
| `ytdLocalTax` | 동 기간 `localTax` 합 |
| `dependentFamilyCount` | `Employee.dependentFamilyCount` (기초자료) |
| `childrenUnder20Count` | `Employee.childrenUnder20Count` |
| `attributionYear` | 귀속 연도 |

**약식 경로** (공제신고서·4대보험료·카드/의료비 **미반영** — NTS FAQ)

```text
1. 근로소득공제     = f(YTD 과세급여)          ← 소득세법 근로소득공제表
2. 근로소득금액     = YTD 과세 − 근로소득공제
3. 인적공제         = 기본공제 150만 × 공제대상가족 수
4. 과세표준         = max(0, 근로소득금액 − 인적공제)
5. 산출세액         = 종합소득세율(과세표준)
6. 근로소득세액공제 = 산출세액 × 55% (한도 내)
7. 결정세액         = max(0, 산출 − 근로소득세액공제 − 자녀세액공제 − 표준세액공제)
8. A02 (6)          = 결정세액 − ytdWithholdingTax   (음수 허용)
9. A02 지방세       = round(결정세액×10%) − ytdLocalTax
```

**표준세액공제**: 2025 과세 130,000원 / 2026+ 130,000원 (소득세법 시행령 — 연도별 상수).

**자녀세액공제**: A01과 동일 `childTaxCreditAmount` (간이세액표와 동일 고시).

### 3-3. A10 · 납부액 (C-1 집계 / C-2 상계)

```text
A10 (6) 가감 징수 = A01(6) + A02(6)
```

**C-2 상계** (`hometax-payment-columns.util.ts`):

```text
refundCredit     = max(0, −A02(6))
A01 (9)          = min(A01(6), refundCredit)     ← 당월조정환급
A01 (10)         = A01(6) − A01(9)
A02 (10)         = A02(6) + A01(9)               ← 상계 반영 후 잔액
A10 (10)         = A01(10) + A02(10)
5단 ⑩ 납부       = max(0, A10(10))
(15) 일반환급    = max(0, −A10(10))             ← 전월이월 없을 때
```

이영희(A01=54,270 · A02=△54,270): A01(9)=54,270 → A10(10)=0 → **납부 0·환급 0**.

---

## 4. 앱 한계 (솔직한 범위)

| 포함 (C-1) | 미포함 (이후) |
|------------|---------------|
| 퇴사일·YTD 스냅샷 집계 | 4대보험료 소득·세액공제 |
| 약식 연말정산 (§3-2) | 직원 공제신고서 제출분 |
| A01/A02 분리 UI·API | (9)(15) 환급세액 조정 자동 |
| 음수 (6) 표시 | 근로소득지급명세서 PDF |

**검증**: Phase 4에서 실제 퇴사 케이스·홈택스 대조. C-1은 **법정 공식 단위 테스트** + 스냅샷 합산 일치.

---

## 5. DB · API

### `WithholdingTaxFiling.hometaxBreakdown` (Json)

```json
{
  "a01": {
    "employeeCount": 2,
    "totalGross": 2200000,
    "withholdingTax": 20000,
    "localTax": 2000
  },
  "a02": {
    "employeeCount": 1,
    "totalGross": 5500000,
    "withholdingTax": -3000,
    "localTax": -300,
    "lines": [
      {
        "employeeId": "...",
        "employeeName": "철수",
        "ytdGross": 5500000,
        "ytdTaxable": 5000000,
        "ytdWithheld": 50000,
        "determinedTax": 47000,
        "adjustmentTax": -3000
      }
    ]
  },
  "a10": {
    "withholdingTax": 17000,
    "monthlyRefundOffset": 3000,
    "netTax": 14000,
    "localTax": 1700,
    "localMonthlyRefundOffset": 300,
    "localNetTax": 1400
  },
  "payment": {
    "incomeTaxDue": 14000,
    "generalRefundTax": 0,
    "localTaxDue": 1400,
    "generalRefundLocalTax": 0
  }
}
```

`GET /withholding-tax/:y/:m` 응답에 `hometaxBreakdown` 포함.  
레거시 flat 필드(`employeeCount`, `totalGross`, …) = **A01** 유지.

---

## 6. 구현 순서

```text
C-1 (본 스프린트)
  docs/26 → midterm-resignation-calculator + spec
  → confirmMonthly A02 집계 + hometaxBreakdown 저장
  → terminatedAt API·setup UI
  → WithholdingHometaxReadyCard A02 블록

C-2 (진행 중)
  hometax-payment-columns + enrich (API·C-1 JSON 보강)
  → WithholdingHometaxReadyCard (9)(10)·A10·5~6단 net
  공제신고서 제출 경로 (선택·보류)

Phase 4
  실제 퇴사 신고 0원 대조
```

---

## 7. 변경 이력

| 날짜 | 내용 |
|------|------|
| 2026-06-02 | 초안 — PPT·별지21호·실무·계산 분리 확정 |

---

*확정: A01=당월 전원 간이세액, A02=퇴사자 YTD+약식정산 조정, (6) 음수=환급.*
