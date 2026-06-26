# 23. 급여·원천세 MVP (1~5인 소형법인)

> **상태**: 2026-06-02 역할 분리·플로우 재정의 확정. **2026-06-09** 홈 급여대장·FILED 발행·할일 3 → `docs/29`.  
> **제품 목적**: `docs/01` §1 — 세무사가 하던 반복 신고를 사용자가 셀프로 끝낸다. 급여 SaaS가 아니다.  
> **장부 분리**: `docs/22` — 급여 축 ≠ 장부 마감 축.  
> **API 상세**: `docs/24_payroll_withholding_api_contract.md`  
> **라우트·홈·CTA**: `docs/24_payroll_withholding_api_contract.md` §3  
> **홈택스 필드 매핑**: `docs/25_hometax_withholding_field_mapping.md`  
> **A02 중도퇴사**: `docs/26_a02_midterm_resignation.md`  
> **셀프 범위·진입 게이트**: `docs/27_withholding_scope_rules.md` (`docs/15` 동형)  
> **4대보험·급여대장**: `docs/28_social_insurance_mvp.md`  
> **홈 급여대장·할일 3·FILED 발행·전표**: `docs/29_payroll_ledger_home_and_journal_flow.md` (**UX SSoT**)

---

## 0. 제품 범위 vs 현재 스프린트

### 스타트텍스 최종 범위 (축소하지 않음)

```text
원천세 → 부가세 → 지급명세서 → 보수총액신고 → 범위 내 법인 결산 → 법인세 신고값 산출
```

현재 작업은 위 중 **첫 번째 신고 엔진(원천세)** 의 **1차 스프린트**다.  
범위에 없는 기능 = 제외가 아니라 **구현 순서상 미착수**.

### 1차 스프린트 vs 출시 완료 (구분 필수)

| 구분 | 의미 |
|------|------|
| **1차 스프린트 완료** | 역할 분리·플로우·API·스냅샷·신고값 연결 **구조** 구현 |
| **출시 가능 완료** | 원천세 엔진 정교함 + **실제 신고 완료 자료와의 대조 검증 통과** |

> **원천세 엔진 출시 완료 기준은 실제 신고 완료 자료와의 대조 검증 통과다.**

출시 전 엔진 완료 기준:

- 국세청 간이세액표 **전체** 반영
- 공제대상가족 수(본인 포함) 반영
- 8세 이상 20세 이하 자녀 수 반영
- 지방소득세 10% 반영
- 절사·반올림 규칙 반영
- 실제 신고자료·홈택스 결과와 대조 — **포함 범위 내 오차 0원**

현재 `simplified-tax/tax-table-2025.data.ts` 의 embedded 구간은 **개발용 임시** 상태다.

**부가세 동형** (`docs/30` §0-1, §14): 구조 구현 ≠ 신고 엔진 완료. 부가세 **출시 완료** = 2024·2025 실제 신고서·별지 제21호 (1)(10)(15)(17)㉰(30) **0원 대조** 후.

---

## 1. 사용자 가치 (절대 규칙)

스타트텍스가 사용자에게 주는 가치:

1. **셀프신고를 끝낼 수 있는 신고값** — 대충이 아니라, 홈택스에 넣을 수 있는 숫자와 근거
2. **반복 입력 최소화** — 매달 같은 급여면 「맞아요」로 끝
3. **역할이 분명한 화면** — 기초자료(평소)와 이번 달 신고(매월)를 섞지 않음

앱이 하지 않는 것: 홈택스 제출 버튼 대행 (`docs/01` §1-4).

---

## 2. 홈 섹션 역할 분리

> **2026-06-09 확정 상세:** `docs/29` — 본 절 요약만 유지.

### 홈 · 급여 (구 「3번 섹션」)

**라벨:** **급여** (subtitle: 기초자료 · 발행된 급여대장)  
**기초 화면 제목:** **급여 기초 · 4대보험** (`/payroll/setup`)

> **보험 정산·환급 (연 1~2회):** `docs/29` **§3-4** — 보험 **항목만** 그 달 스냅샷에 일회 반영. 별도 메뉴 없음.  
> **대표용 안내 문구:** `docs/29` **§12**

**언제:** 최초 등록, 기본값·보험 변경, 직원 추가·퇴사. **매달 급여 전용 입력 화면 아님.**

| 관리 항목 | 저장 위치 |
|-----------|-----------|
| 대표·직원 이름 | `Employee.name` |
| 기본급 | `Employee.baseSalary` |
| 비과세 기본값 | `Employee.defaultNonTaxableMeal` |
| 공제대상가족 수 (본인 포함) | `Employee.dependentFamilyCount` |
| 8세 이상 20세 이하 자녀 수 | `Employee.childrenUnder20Count` |
| 4대보험 | `Employee.insuranceEnrolled` (+ `insuranceApplied` 레거시) |
| 산재 요율 | `Corporation.workersCompRate` |

**UI (`/payroll/setup` 등):**

- 대표·직원 **개별 카드** (보험 필드 포함)
- **발행된 급여대장** — 섹션/대문 클릭 → **월별 목록** (FILED 된 달만, 읽기 전용)
- **금지:** 맨 위 「이번 달 급여대장」 미리보기 · 원천세 직링크

**편집 SSoT:** 급여·보험 숫자는 **오직 여기**. FILED 된 달 아카이브는 **불변**; 수정은 **다음 달부터** 반영 (`docs/29` §3-3).

**4대보험 문구 (UI·문서 공통):**

> 4대보험은 **급여대장·실지급**에 반영됩니다 (`docs/28`).  
> **원천세 A01 간이세액** 계산식에는 보험료를 넣지 않습니다 (`docs/26` 약식 동일).

「원천세 계산과 무관」 표현 **사용 금지**.

### 신고 · 원천세 (신고 섹션 — 구조 변경 없음)

**언제:** 매 귀속월.  
**진입:** 홈 **신고 섹션** → `/filing/withholding`  
**주의:** 원천세는 **할일이 아님**. 매달 신고해야 하므로 **신고 섹션**에 표시.

```text
홈 급여대장(기초) 확보
→ 신고 진입 시 prepare (스냅샷 upsert — 홈 3 숫자 기준)
→ 「이번 달도 지난달과 같나요?」
   ├─ 맞아요 → confirm → READY → 홈택스 입력 안내
   └─ 변동 있어요 → 홈 급여대장 수정 → 재진입
→ 「홈택스 신고 완료」→ FILED
   → 그 달 급여대장 발행(아카이브) + 발생전표 초안 + 할일 3 오픈 (`docs/29` §5)
```

**매달 홈 급여대장에서 급여를 새로 입력하게 만들지 않는다** (변동 시만 수정).

### 할일 · 급여 비용처리 (할일 3)

→ `docs/29` §7. FILED 전 잠금 · FILED 후 **발생전표 확인만** (편집 없음).

---

## 3. 3번 완료 조건 vs 1번 완료 조건

### 상태 3분리 (절대 혼동 금지)

| 상태 | 의미 | 판정 기준 |
|------|------|-----------|
| **3번 기초자료 완료** | 사용자가 기초자료를 확인·저장함 | `Employee.setupSavedAt != null` (+ 게이트 조건) |
| **귀속월 급여 확인 완료** | 해당 월 스냅샷 확정 | `MonthlyPayrollSnapshot.confirmed = true` (전원) |
| **원천세 신고값 준비** | 해당 월 홈택스 입력값 사용 가능 | `WithholdingTaxFiling.status = READY` |
| **원천세 신고 완료** | 홈택스 신고 완료 처리 | `WithholdingTaxFiling.status = FILED` |
| **급여대장 발행** | FILED 시 해당 월 아카이브 | `docs/29` §5 |

`setupSavedAt` 은 **「기초자료를 사용자가 확인 또는 저장했다」**는 뜻이지,  
**원천세 신고값이 정확하다**는 뜻이 **아니다**.  
정확도는 출시 게이트(간이세액표 전체 + 대조 검증)에서 별도 검증한다.

### 3번 `SETUP_DONE` (기초자료 준비됨)

활성 직원(대표 포함)마다:

| 조건 | 설명 |
|------|------|
| 대표 또는 직원 존재 | 최소 대표 1명 |
| 기본급 | `baseSalary > 0` |
| 공제 정보 | `dependentFamilyCount >= 1` (본인 포함) |
| 비과세 | **3번 카드에서 사용자가 저장한 값** (0원 허용). DB default만으로 완료 처리하지 않음 |

3번이 `SETUP_DONE` 이어도 **원천세 신고 완료가 아니다.**

### 1번 `READY` (이번 달 신고값 확정)

| 조건 | 설명 |
|------|------|
| 해당 귀속월 스냅샷 | 전원 `confirmed = true` |
| 원천세 filing | `WithholdingTaxFiling.status = READY` |

| 홈 1번 상태 | 의미 |
|-------------|------|
| `SETUP_REQUIRED` | 3번 미완료 → setup 유도 |
| `NEED_CONFIRM` | 스냅샷 있으나 미확정 |
| `READY` | confirm 완료, 홈택스 안내 가능 |
| `DRAFT` | reopen 후 재확인 필요 |

---

## 4. 스냅샷 규칙 (고정)

### 생성 시점

**1번 원천세 플로우 첫 진입** 시 `POST /payroll/snapshots/prepare`:

1. 3번 `SETUP_DONE` 검증. 미충족 시 `PAYROLL_SETUP_INCOMPLETE` → 3번 유도.
2. 활성 직원별 해당 귀속월 `MonthlyPayrollSnapshot` **upsert**:
   - `grossSalary` ← `Employee.baseSalary`
   - `nonTaxableAmount` ← `Employee.defaultNonTaxableMeal`
   - 세액 ← 간이세액표 자동 계산
   - `confirmed = false`
3. 이미 확정된 달은 prepare 스킵(또는 `ALREADY_CONFIRMED`).

**메모리 draft만 반환하는 패턴 금지.** 1번 플로우는 DB row 기준.

### 확인·수정

| 사용자 행동 | API | 결과 |
|-------------|-----|------|
| 맞아요 | `POST .../confirm` | 스냅샷 확정 + filing READY |
| 변동 있어요 | `PUT .../snapshots` | 이번 달 스냅샷만 수정 |
| 기본값도 저장 | `PUT .../snapshots` + `updateMaster: true` | 스냅샷 + `Employee` 기본값 동시 갱신 |
| 다시 계산 | override 해제 후 재계산 | `isTaxOverridden = false` |
| 수정 후 확정 | `PUT` → `confirm` | 위와 동일 |

### reopen

`POST /payroll/snapshots/reopen` — 스냅샷 `confirmed=false`, filing `DRAFT`. row 삭제 없음.

### 미지급

`ACCRUED_UNPAID` 도 귀속월 원천세 신고값에 **포함** (`docs/05` §9-5). 1번 플로우에서 지급상태 확인.

---

## 5. 신고값 산출 파이프라인 (고정)

```text
총급여
→ 비과세 차감
→ 과세급여
→ 국세청 간이세액표 조회 (전체 표, taxTableVersion)
→ 공제대상가족 수 열 선택
→ 8~20세 자녀 세액공제 차감
→ 원천세
→ 지방소득세 (10%)
→ 직원별 합산
→ WithholdingTaxFiling 집계
→ 홈택스 입력값 안내
```

수동 수정: `isTaxOverridden = true` — 자동 덮어쓰기 금지. 「다시 계산」으로 복원.

---

## 6. 직원(Employee)

| 필드 | 설명 |
|------|------|
| name | 이름. 대표 lazy 시 `"대표"`, 3번에서 수정 |
| isRepresentative | 대표 여부 |
| baseSalary | 기본급 → 스냅샷 초안 |
| defaultNonTaxableMeal | 비과세 기본값. **default 0**. UI 빈 칸 |
| dependentFamilyCount | 공제대상가족 수 (본인 포함) |
| childrenUnder20Count | 8세 이상 20세 이하 자녀 수 |
| insuranceEnrolled | `NONE` \| `REPRESENTATIVE` \| `EMPLOYEE` (`docs/28`). 레거시 `insuranceApplied` 호환 |
| setupSavedAt | (신규) 3번 카드 최초·갱신 저장 시각. 완료 게이트용 |

대표 생성: `createForUser` 시 `representativeName` + Employee. 기존 회사 lazy 생성 유지.

---

## 7. 월(귀속) 기준

- `(year, month)` = **귀속월** = `currentYearMonth()` 전달 규칙 (`docs/22`와 동일).
- UI: `5월 귀속 · 6월 5일 지급` / 미지급: `5월 귀속 · 미지급(원천세 신고 포함)`.

---

## 8. DB 정리 방침

→ `docs/24_payroll_withholding_api_contract.md` §4

요약:

- `default_non_taxable_meal` schema default: **200000 → 0**
- 기존 테스트 행: 마이그레이션으로 200000 → 0 (또는 `setupSavedAt IS NULL` 이면 미완료 처리)
- 사용자 명시 입력·3번 저장 전에는 신고값에 쓰이지 않음

---

## 9. 라우트·홈 (요약)

→ 상세: `docs/24` §3

| 경로 | 역할 | 비고 |
|------|------|------|
| `/payroll/setup` | 홈 · **급여대장** (기초 + 발행 이력) | **신규** |
| `/filing/withholding` | 신고 · 원천세 | 확장 |
| `/payroll/monthly` | — | **폐기** |
| `/payroll/employees` | — | **setup에 통합 후 폐기** |

---

## 10. API (요약)

→ 상세: `docs/24` §2

| 영역 | 엔드포인트 |
|------|------------|
| Setup | `GET /payroll/setup-status`, `GET/PATCH /employees` |
| Snapshot | `POST /payroll/snapshots/prepare`, `GET/PUT /payroll/snapshots`, `confirm`, `reopen` |
| 상태 | `GET /payroll/month-status` |
| Filing | `GET /withholding-tax/:year/:month` |

레거시 `GET/PUT /payroll/monthly` — 구현 시 deprecate, snapshots로 대체.

---

## 11. 구현 순서 (준비 → 코드)

```text
① docs/23 갱신          ← 본 문서
② API 계약서            ← docs/24 §2
③ 라우트·홈·CTA 매핑    ← docs/24 §3
④ DB 정리 방침          ← docs/24 §4
⑤ 구현 체크리스트       ← docs/24 §5
⑥ 확인 후 코드 구현
```

---

## 12. 이후 스프린트 (제품 범위, 미착수)

- 간이세액표 전체 import + 대조 테스트 (출시 게이트)
- 4대보험 요율 계산 연결 (`docs/28` — 진행 중)
- 지급명세서 (`docs/03` §5)
- 보수총액신고
- 부가세·결산·법인세 신고값

---

*확정: 역할 분리 · 스냅샷 upsert · 확인 플로우 · 구조 완료 ≠ 출시 완료.*
