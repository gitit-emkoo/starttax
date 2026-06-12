# 28. 4대보험 MVP — 급여대장 · 실무 설계 SSoT

> **상태**: 2026-06-02 초안 확정 (세무 실무·KWCC 2024-03 대조).  
> **제품 목적**: 5인 미만 소형 법인 **급여대장** 정확도. 원천세(A01)와 **분리**.  
> **관련**: `docs/23`, `docs/24`, `docs/27`, `docs/11` (예수금), `docs/26` §3-2 (A02 약식)  
> **홈·할일·FILED·전표 UX**: `docs/29_payroll_ledger_home_and_journal_flow.md`

---

## 1. 문서 목적

소형 법인 대표가 **매월 같은 루트**로 4대보험을 확인·확정하고, **원천세 플로우에서 재입력 없이** 급여대장·실지급을 쓰게 한다.

**세무 실무 원칙 (본 문서 기준):**

1. **4대보험 ≠ 원천세** — 홈택스 A01 (6)에 넣지 않는다. 급여명세·급여대장·예수금(직원부담) 축.
2. **보수월액 기준** — 보험료 산정 기준은 **기본급 중심** (KWCC: 자가운전보조금은 지급합계에만, 보험·원천 총지급 합계와 분리).
3. **역할별 가입** — 대표·직원 **부담 종류가 다름** (실무 표준).
4. **평상시 동일** — 급여·요율 불변이면 **매달 같음** → 「맞아요」 한 번.
5. **변동 달만 수정** — 요율 변경·정산·환급·추가납부·입퇴사·보수 변경.

---

## 2. 타겟 시나리오 (포함)

| 시나리오 | 처리 |
|----------|------|
| 대표: 건강·국민·장기요양 | 직원부담 명세서 공제 |
| 직원: 건강·국민·고용·장기요양 + **산재(사업주만)** | 명세서 + 회사부담 합계 |
| 매월 보수 동일 | prepare → **맞아요** |
| 보수·요율·정산 변동 | **변동 있어요** → 수정 → 확정 |
| 원천세 0원 달 (저소득) | 4대보험·급여대장 **그대로** (KWCC 2024-03) |

---

## 3. 범위 밖 (MVP 제외)

| 항목 | 이유 |
|------|------|
| 4대보험 **연말 정산** 자동화 (건강·고용 등) | 변동 달 **수동 입력**으로 흡수 |
| **피부양자**·건강보험 특수 케이스 | 소형 법인 드묾 |
| **일용·단기** 별도 보험 체계 | 일용 축 미착수 |
| 원천세 **A01 보험료 공제** 반영 | 간이세액 경로와 별개 (`docs/26`) |
| 회계 **전표 자동** (복리후생·예수금) | 보수총액·결산 축 — 🔲 후속 |

---

## 4. 역할별 부담 (KWCC 실무 반영)

### 4-1. 직원부담 (급여명세 **공제**)

| 종목 | 대표 | 일반 직원 |
|------|:----:|:---------:|
| 국민연금 | ✅ | ✅ |
| 건강보험 | ✅ | ✅ |
| 장기요양보험 | ✅ (건강 연동) | ✅ |
| 고용보험 | ❌ | ✅ |
| 산재보험 | ❌ | ❌ (근로자 부담 없음) |

### 4-2. 사업주부담 (급여대장 **회사부담** 열)

| 종목 | 대표 | 일반 직원 |
|------|:----:|:---------:|
| 국민·건강·장기·고용 | 각 **사업주 분** | 각 **사업주 분** |
| 산재보험 | ✅ (해당 시) | ✅ |

> KWCC 2024-03: 직원 명세서에 산재 없음 = **정상**. 회사부담만 별도 집계.

---

## 5. 보수월액 · 지급 · 원천 총지급 (실무 구분)

```text
보험료 산정 기준(보수월액)  ≈  Employee.baseSalary  (MVP)
지급합계(급여대장)           =  baseSalary + Σ 비과세/수당
원천 A01 (5) 총지급          =  Σ 과세·신고 대상 지급 (KWCC: 기본급 합 1,731,600)
                              ≠ 지급합계 2,006,600 (자가운전 275,000 제외)
```

**MVP:**

- **4대보험** → `insuranceBaseSalary` = 기본급 (스냅샷 = 마스터, 변동 시 수정)
- **비과세** → 기존 `nonTaxableAmount` (식대 등). **자가운전** → 🔲 `defaultNonTaxableCar` 또는 수당 필드 (Phase 28-B, 원천·지급합계 정확도용)

---

## 6. 데이터 모델

### 6-1. Corporation (신규)

| 필드 | 설명 |
|------|------|
| `workersCompRate` | 산재보험 요율 (업종별, **법인 마스터** 1값). MVP 수동 입력. |

### 6-2. Employee (기초자료 · 3번)

| 필드 | 설명 |
|------|------|
| `isRepresentative` | true → §4-1 대표 부담 세트 |
| `insuranceApplied` | **deprecated 방향** → `insuranceEnrolled` 로 대체 (아래) |
| `insuranceEnrolled` | `NONE` \| `REPRESENTATIVE` \| `EMPLOYEE` — 가입 프로필 |
| `baseSalary` | 보험·급여 산정 기본 |

**가입 프로필 기본값 (생성 시):**

```text
isRepresentative=true  → insuranceEnrolled=REPRESENTATIVE
그 외 활성 직원       → insuranceEnrolled=EMPLOYEE
미가입                 → NONE (insuranceApplied=false 와 동일)
```

### 6-3. MonthlyPayrollSnapshot (귀속월 · 확정 단위)

**직원부담 (공제):**

| 필드 | 설명 |
|------|------|
| `nationalPensionEmployee` | 국민연금 |
| `healthInsuranceEmployee` | 건강보험 |
| `longTermCareEmployee` | 장기요양 |
| `employmentInsuranceEmployee` | 고용보험 |
| `insuranceEmployeeTotal` | 공제 합계 |

**사업주부담:**

| 필드 | 설명 |
|------|------|
| `nationalPensionEmployer` | … |
| `healthInsuranceEmployer` | … |
| `longTermCareEmployer` | … |
| `employmentInsuranceEmployer` | … |
| `workersCompEmployer` | 산재 (직원당) |
| `insuranceEmployerTotal` | 회사부담 합계 |

**메타:**

| 필드 | 설명 |
|------|------|
| `insuranceBaseSalary` | 당월 보험 산정 보수 |
| `insuranceRateVersion` | 적용 요율 고시 버전 (예: `2026-01`) |
| `isInsuranceOverridden` | 수동 수정 여부 |
| `netPay` | **실지급** = 지급합계 − 공제합계 − 원천세 − 지방세 |

**기존 필드 유지:** `grossSalary`, `nonTaxableAmount`, `taxableSalary`, `withholdingTax`, `localTax` — 원천세 축 불변.

---

## 7. 계산 · 요율

- **소스**: 국민·건강·고용·산재 **최신 고시** (귀속월 기준 버전 테이블, `import` 스크립트 — 간이세액표와 동형).
- **상·하한**: 고시 보수 상한/하한 적용 후 **절사 규칙** 종목별 반영.
- **장기요양**: 건강보험료 × 요양요율 (건보 산출 후).
- **고용**: 근로자·사업주 각 요율 (대표 제외).
- **산재**: `insuranceBaseSalary × workersCompRate` (사업주만).
- **재계산**: prepare 시 자동. `isInsuranceOverridden=true` 이면 덮어쓰기 금지.

---

## 8. 플로우 (계산 · 발행 · 전표)

> **UI·섹션 역할 (2026-06-09):** `docs/29` — 본 절은 **계산·데이터** SSoT.

```text
홈 · 급여대장 — insuranceEnrolled, baseSalary, workersCompRate (편집 SSoT)
    ↓
신고 · 원천세 — prepare (홈 3 숫자 → 스냅샷 upsert: 급여·원천·4대보험)
    ↓
「이번 달도 지난달과 같나요?」→ confirm → READY → FILED
    ↓
FILED → 급여대장 발행(홈 3 아카이브) + 발생전표 초안
    ↓
할일 3 · 급여 비용처리 — 발생전표 확인 (편집 없음)
    ↓
할일 4 · 통장 — 지급·상계
```

**변동:** 홈 **급여대장**에서 수정 → 신고 재진입 (`docs/29` §4).

**스냅샷 override (MVP):** 정산·환급·추가납부 — **`docs/29` §3-4** 확정.  
동일 화면(`/payroll/setup`)에서 보험 **항목 금액**만 수정 → **그 신고월 스냅샷**만 (`isInsuranceOverridden`). **기초자료(Employee) 불변.** 별도 「이번 달만」 메뉴·원천세 편집 **금지**. 할일 3은 **확인만**.

**UI (2026-06-09):** `docs/02` W-04 별도 바텀시트 **폐기**. 1번 확인 카드에 4대보험 **통합** → **`docs/29`로 supersede** (원천세 READY = A01만; 급여대장 = 홈 3; 전표 = 할일 3).

---

## 9. 원천세와의 관계 (명시)

| | 4대보험 | 원천세 A01 |
|--|---------|------------|
| 홈택스 표 | 없음 | (4)(5)(6)… |
| KWCC 3월 | 공제 157,560 | 납부 **0** |
| 스냅샷 | insurance* 필드 | withholdingTax |
| prepare | 같이 계산 | 같이 계산 |
| confirm | **한 번에** 확정 | **한 번에** 확정 |

`WithholdingTaxFiling` 집계는 **변경 없음** (과세·원천만).  
급여대장 API/화면은 스냅샷 **insurance + netPay** 노출.

---

## 10. 기존 설계 문서 충돌 점검

| 문서 | 내용 | 조정 |
|------|------|------|
| **docs/23** §「원천세 계산 미연결」 | 4대보험 저장만 | ✅ **의도 유지** — 원천 **세액표**에 보험 미반영. **급여대장·실지급**은 스냅샷 연결 (`docs/28`) |
| **docs/24** `PayrollSnapshotLine` | 보험 필드 없음 | ✅ §11 API 확장. **breaking 아님** (필드 추가) |
| **docs/24** `flowStep` `EDIT` | 코드는 `NEED_PREPARE` | ⚠️ 문서를 코드에 맞게 정리 (별도 티켓) |
| **docs/02** W-04 별도 바텀시트 | 4대보험 단계 분리 | ✅ **`docs/29`** — 홈 급여대장 + 할일 3 전표 |
| **docs/26** A02 약식 | 4대보험료 정산 미반영 | ✅ **유지** — A02 MVP 변경 없음 |
| **docs/27** | 4대보험 급여대장 🔲 | ✅ 본 문서로 구현 착수 |
| **Employee.insuranceApplied** | boolean | ⚠️ `insuranceEnrolled` enum 추가, 마이그레이션 시 매핑 |
| **자가운전보조금** | 필드 없음 | ⚠️ KWCC 총지급 불일치 — **Phase 28-B** (비과세 수당). 4대보험 MVP **차단 아님** |
| **docs/11** 예수금 4대보험 | 자동 전표 | 🔲 후속. 스냅샷만 먼저 |

**충돌 없음 (확인):** 원천세 FILED·A02·C-2·간이세액표 경로.

---

## 11. API 확장 (docs/24 추가 예정)

### `PayrollSnapshotLine` 추가 필드

```ts
insuranceEnrolled: 'NONE' | 'REPRESENTATIVE' | 'EMPLOYEE';
insuranceBaseSalary: number;
nationalPensionEmployee: number;
healthInsuranceEmployee: number;
longTermCareEmployee: number;
employmentInsuranceEmployee: number;
insuranceEmployeeTotal: number;
nationalPensionEmployer: number;
healthInsuranceEmployer: number;
longTermCareEmployer: number;
employmentInsuranceEmployer: number;
workersCompEmployer: number;
insuranceEmployerTotal: number;
netPay: number;
insuranceRateVersion: string;
isInsuranceOverridden: boolean;
differsFromMasterInsurance: boolean;
```

### `PUT /payroll/snapshots` lines

- 보험 항목 optional override → `isInsuranceOverridden=true`

### `PATCH /corporations/me` (또는 setup)

- `workersCompRate: number`

### `GET /employees`

- `insuranceEnrolled` 반환

---

## 12. 검증 픽스처 (KWCC 2024-03 · 참고)

**조건:** 기본급 577,200 · 대표 1 + 직원 2 · 자가운전 137,500×2

| | 대표 | 직원 (각) |
|--|------|-----------|
| 국민 | 25,960 | 25,960 |
| 건강 | 20,460 | 20,460 |
| 장기 | 2,640 | 2,640 |
| 고용 | — | 5,190 |
| 공제합 | 49,060 | 54,250 |
| 실지급 | 528,140 | 660,450 |

**2026 요율** 적용 시 위 금액과 **완전 일치 불필요** — **구조·역할·0원 원천** 검증용.

---

## 13. 구현 순서

```text
28-1  docs 확정 + 요율 data import 스크립트
28-2  insurance-calculator + 단위 테스트 (KWCC 구조)
28-3  schema migration + prepare/confirm 연동
28-4  모바일: 확인 카드에 공제·실지급·회사부담 요약
28-5  (선택) 28-B: 자가운전 등 비과세 수당 필드
```

---

## 14. 변경 이력

| 날짜 | 내용 |
|------|------|
| 2026-06-02 | 초안 — KWCC 2024-03·역할별 부담·스냅샷·충돌 점검 |
| 2026-06-09 | §8 UI → `docs/29` (홈 급여대장·FILED·할일 3) |

---

*확정: 4대보험=기초+스냅샷·평상시 맞아요·원천세 분리·대표/직원/산재 실무.*
