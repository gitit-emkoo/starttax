# 33. 홈택스 근로소득 지급명세서 — 필드 매핑 · UI 안내

> **상태**: 2026-06-02 — 사용자 캡처(`docs/assets/hometax-employed-income/`) + 국세청 직접작성 매뉴얼 기준.  
> **관련**: `docs/03` §5, `docs/32` (간이지급명세 동형), `docs/29` (FILED 급여대장)  
> **구현**: `employed-income-hometax-payload.util.ts`, `EmployedIncomeHometaxReadyCard.tsx`

---

## 0. 확정 원칙

| # | 원칙 |
|---|------|
| 1 | READY 화면은 **홈택스 칸 번호 + 한글 라벨 + 값**만 보여준다. |
| 2 | **입력 SSoT** = FILED **발행 급여대장** 연간 합산. 신고 화면은 **편집 없음**. |
| 3 | 홈택스 **조작법·공제 팝업 튜토리얼**은 앱에 넣지 않는다. |
| 4 | 앱에 없는 값(주민번호 등)은 「홈택스에서 입력」 한 줄로 처리한다. |

---

## 1. 신고 기본 (정기제출)

| 홈택스 라벨 | 앱 안내값 |
|-------------|-----------|
| (지급)명세서 | 근로소득 지급명세서 |
| 제출대상 | 정기제출 |
| 귀속년도 | `taxYearLabel` (예: 2025년) |
| 제출년월 | `filingDueLabel` (예: 2026년 3월) |
| 합산 근거 | FILED 급여대장 N개월 |

**캡처**: `slide-01-basic.png`

---

## 2. 근로자별 (주(현) — MVP)

| 홈택스 코드 | 라벨 | 스타트텍스 소스 | 비고 |
|-------------|------|-----------------|------|
| (6) | 성명 | `Employee.name` | |
| (7) | 주민등록번호 | **홈택스에서 입력** | 앱 미저장 |
| (13) | 급여 | 연간 `grossSalary` | 상여 0 가정 → (21)과 동일 |
| (20) | 비과세소득계 | 연간 `nonTaxableAmount` | 0이면 행 생략 |
| (21) | 총급여 | 연간 `grossSalary` | |
| (79) | 소득세 | 연간 `withholdingTax` | 차가감 / 기납부 |
| (80) | 지방소득세 | 연간 `localTax` | |
| (77) | 차가감징수세액(계) | 소득세+지방 | |
| · | 연말정산구분 | 중도퇴사 | `terminatedAt`이 귀속연도일 때만 |

**캡처**: `slide-02-detail.png` ~ `slide-04-tax-calc.png`

**MVP 제외 (해당 없으면 0 / 생략):**

- 종(전) 근무처, 소득/세액공제 명세, 기부금, 주택, 연금저축 등

---

## 3. 합계 (작성목록 / 제출 전 대조)

| 홈택스 라벨 | 스타트텍스 |
|-------------|------------|
| 근로자 수 | `payeeCount` |
| (21) 총급여 합계 | `totals.grossSalary` |
| (79) 소득세 합계 | `totals.withholdingTax` |
| (80) 지방소득세 합계 | `totals.localTax` |
| (77) 차가감징수세액 합계 | 소득세+지방 |

**캡처**: `slide-05-list.png`

---

## 4. 캡처 자산

| 파일 | 내용 |
|------|------|
| `slide-01-basic.png` | 기본사항 — 정기/귀속/제출년월 |
| `slide-02-detail.png` | 상세내역 — 인적사항·근무처별 소득 |
| `slide-03-deduction.png` | 비과세·소득/세액공제 |
| `slide-04-tax-calc.png` | 특별공제·결정세액 |
| `slide-05-list.png` | 차가감징수·작성목록 |

---

## 5. 상태 저장

| 단계 | DB |
|------|-----|
| prepare | `PaymentStatementFiling` READY + `hometaxPayload` JSON |
| markFiled | status FILED, `filedAt`, optional `receiptNumber` |

결산/세무사 인계용으로 **신고 완료 시점 payload 스냅샷**이 고정된다.
