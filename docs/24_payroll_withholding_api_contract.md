# 24. 급여·원천세 API 계약 · 라우트 · DB · 구현 체크리스트

> **상태**: 2026-06-02 준비 SSoT. **2026-06-09** 홈 급여대장·할일 3·FILED → `docs/29`.  
> **홈택스 UI 매핑**: `docs/25_hometax_withholding_field_mapping.md`  
> **UX SSoT**: `docs/29_payroll_ledger_home_and_journal_flow.md`

---

# §2. API 계약서

## 2-1. 역할 분류

| API 그룹 | 담당 | 책임 |
|----------|------|------|
| **Setup** | 홈 · **급여대장** | Employee 기초(보험 포함)·`setupSavedAt` |
| **Snapshots** | 신고 · 원천세 | 귀속월 스냅샷 prepare·confirm (`docs/29`) |
| **Month status** | 신고 + 할일 | 월별 게이트 (홈 카드용) |
| **Withholding filing** | 신고 · 원천세 | READY·**FILED** · 홈택스 안내 |
| **Payroll journals** *(예정)* | 할일 3 | FILED 후 발생전표 (`docs/29` §11) |

---

## 2-2. Setup API (3번 기초자료)

### `GET /payroll/setup-status`

3번 섹션 완료 여부. 홈 3번 카드 상태용.

**Query:** 없음 (귀속월 무관 — 마스터 데이터)

**Response `data`:**

```ts
{
  status: 'SETUP_REQUIRED' | 'SETUP_DONE';
  activeEmployeeCount: number;
  incompleteEmployees: Array<{
    employeeId: string;
    name: string;
    isRepresentative: boolean;
    missing: Array<'BASE_SALARY' | 'DEPENDENT_COUNT' | 'SETUP_NOT_SAVED'>;
  }>;
}
```

**완료 규칙 (`SETUP_DONE`):**

- 활성 직원 ≥ 1 (대표 포함)
- 각 직원: `baseSalary > 0`, `dependentFamilyCount >= 1`, `setupSavedAt != null`

비과세 0원은 유효. `setupSavedAt` 은 3번 카드 저장 시 설정.

**상태 3분리 (절대 혼동 금지):**

- `setupSavedAt` 있음 → 3번 기초자료 완료 (정확도 보증 아님)
- snapshot `confirmed` → 해당 귀속월 급여 확인 완료
- filing `READY` → 해당 귀속월 원천세 신고값 준비 완료

---

### `GET /employees`

기존 유지. `/payroll/setup` 화면 데이터 소스.

**Response:** 직원 목록 + `setupSavedAt`, `insuranceApplied`, 공제 필드 등.

---

### `POST /employees`

기존 유지. 직원 추가.

**Body:** `name`, `baseSalary`, `defaultNonTaxableMeal?`, `dependentFamilyCount`, `childrenUnder20Count?`, `insuranceApplied?`

**Side-effect:** `setupSavedAt = now()` (생성 시 저장 완료로 간주)

---

### `PATCH /employees/:id`

기존 유지. 카드 인라인 저장.

**Body:** 위 필드 optional

**Side-effect:** `setupSavedAt = now()`

---

## 2-3. Snapshots API (1번 원천세 플로우)

> 네이밍: `monthly` 대신 **`snapshots`** — 「매달 급여 입력」이 아닌 「귀속월 스냅샷」 의미.

### `POST /payroll/snapshots/prepare`

1번 플로우 **첫 진입** 시 호출. 기본값 → DB upsert.

**Body:**

```ts
{ year: number; month: number; }
```

**처리:**

1. `setup-status` 검증 → 미완료 시 `422 PAYROLL_SETUP_INCOMPLETE`
2. 활성 직원별 `MonthlyPayrollSnapshot` upsert (미확정만; 확정된 달은 `409 PAYROLL_ALREADY_CONFIRMED`)
3. gross/nonTaxable/tax 자동 계산

**Response:** `GET /payroll/snapshots` 와 동일 구조.

---

### `GET /payroll/snapshots?year=&month=`

해당 귀속월 스냅샷 + 계산된 세액 라인.

**Response `data`:**

```ts
{
  year: number;
  month: number;
  monthKey: string;
  flowStep: 'CONFIRM_SAME' | 'EDIT' | 'READY';
  // CONFIRM_SAME: 미확정, prepare 직후 맞아요 대기
  // EDIT: 사용자가 변동 수정 중
  // READY: 전원 confirmed
  lines: PayrollSnapshotLine[];
  allConfirmed: boolean;
}
```

**`PayrollSnapshotLine`:**

```ts
{
  employeeId: string;
  employeeName: string;
  isRepresentative: boolean;
  grossSalary: number;
  nonTaxableAmount: number;
  taxableSalary: number;
  withholdingTax: number;
  localTax: number;
  isTaxOverridden: boolean;
  taxTableVersion: string;
  paymentStatus: 'PAID' | 'ACCRUED_UNPAID';
  paymentDate: string | null;
  confirmed: boolean;
  dependentFamilyCount: number;
  childrenUnder20Count: number;
  insuranceApplied: boolean;
  // 마스터와 다른지 (UI 「지난달/기본값과 다름」 힌트)
  differsFromMaster: boolean;
}
```

**`flowStep` 판정:**

- `allConfirmed` → `READY`
- 그 외 스냅샷 row 존재 → `CONFIRM_SAME`
- row 없음 → 클라이언트가 `prepare` 먼저 호출

---

### `PUT /payroll/snapshots`

변동 수정. 확정된 달은 `409 PAYROLL_MONTH_CLOSED`.

**Body:**

```ts
{
  year: number;
  month: number;
  lines: Array<{
    employeeId: string;
    grossSalary?: number;
    nonTaxableAmount?: number;
    withholdingTax?: number;      // override 시
    localTax?: number;
    isTaxOverridden?: boolean;
    paymentStatus?: 'PAID' | 'ACCRUED_UNPAID';
    paymentDate?: string | null;
    recalculate?: boolean;        // true → override 해제·재계산
    updateMaster?: boolean;       // true → Employee 기본값도 동시 갱신
  }>;
}
```

**`updateMaster: true` 시 Employee 갱신 필드:**

- `baseSalary` ← `grossSalary`
- `defaultNonTaxableMeal` ← `nonTaxableAmount`
- `setupSavedAt` 갱신

---

### `POST /payroll/snapshots/confirm`

「맞아요」 또는 수정 후 확정.

**Body:** `{ year, month }`

**Side-effect:**

1. 전 라인 `confirmed = true`
2. `WithholdingTaxFiling` upsert, `status = READY`
3. 합계: totalGross, totalNonTaxable, totalTaxable, withholdingTax, localTax, totalPayment

**에러:**

- 스냅샷 없음 → `404 PAYROLL_SNAPSHOT_NOT_FOUND`
- 라인 0명 → `422 PAYROLL_NO_ACTIVE_EMPLOYEES`

---

### `POST /payroll/snapshots/reopen`

**Body:** `{ year, month }`

**Side-effect:** snapshots `confirmed=false`, filing `status=DRAFT`

---

### `GET /payroll/month-status`

홈 **1번 원천세** 카드 상태. (이름 유지 — 「이번 달 원천세 월 상태」)

**Query:** `year`, `month`

**Response `data`:**

```ts
{
  year: number;
  month: number;
  setupStatus: 'SETUP_REQUIRED' | 'SETUP_DONE';
  payrollStatus: 'NEED_PREPARE' | 'NEED_CONFIRM' | 'CONFIRMED';
  filingStatus: 'NONE' | 'DRAFT' | 'READY' | 'FILED';
}
```

**`filingStatus`:**

| 값 | 의미 | 급여대장 아카이브 | 할일 3 |
|----|------|-------------------|--------|
| NONE / DRAFT | 미준비 | 없음 | 잠금 |
| READY | confirm 완료, 홈택스 입력 중 | 없음 | 잠금 |
| **FILED** | 홈택스 신고 완료 | **발행** | **전표 확인** |

**홈 신고 · 원천세 subtitle 매핑:**

| setup | payroll | filing | 홈 subtitle |
|-------|---------|--------|-------------|
| SETUP_REQUIRED | * | * | 기초자료 등록이 필요해요 |
| SETUP_DONE | NEED_PREPARE / NEED_CONFIRM | DRAFT / NONE | 이번 달 급여 확인이 필요해요 |
| SETUP_DONE | CONFIRMED | READY | 홈택스 입력값이 준비됐어요 |
| SETUP_DONE | CONFIRMED | **FILED** | 원천세 신고 완료 |

---

## 2-4. Withholding Filing API (1번 — 신고값 조회)

### `GET /withholding-tax/:year/:month`

기존 유지. **confirm 후** 조회.

**Response:** 기존 + `hometaxGuideMessage`, 합계 필드.

**에러:**

- 미확정 → `422 PAYROLL_NOT_CONFIRMED` (1번 플로우로 유도)

---

## 2-5. 레거시 deprecate

| 기존 | 처리 |
|------|------|
| `GET /payroll/monthly` | → `GET /payroll/snapshots` |
| `PUT /payroll/monthly` | → `PUT /payroll/snapshots` |
| `POST /payroll/monthly/confirm` | → `POST /payroll/snapshots/confirm` |
| `POST /payroll/monthly/reopen` | → `POST /payroll/snapshots/reopen` |

구현 시 alias 유지 가능(1 릴리스), 모바일은 snapshots만 사용.

---

## 2-6. 에러 코드 (추가)

| code | HTTP | 의미 |
|------|------|------|
| `PAYROLL_SETUP_INCOMPLETE` | 422 | 3번 미완료 |
| `PAYROLL_SNAPSHOT_NOT_FOUND` | 404 | prepare 전 조회 |
| `PAYROLL_ALREADY_CONFIRMED` | 409 | prepare/reopen 충돌 |
| `PAYROLL_MONTH_CLOSED` | 409 | 확정 후 PUT |
| `PAYROLL_NOT_CONFIRMED` | 422 | filing 조회 시 |
| `PAYROLL_NO_ACTIVE_EMPLOYEES` | 422 | 확정 불가 |

---

# §3. 라우트 · 홈 · CTA 매핑표

## 3-1. 화면 라우트

| 경로 | 파일 (예정) | 섹션 | 역할 |
|------|-------------|------|------|
| `/payroll/setup` | `payroll/setup.tsx` | 홈 · **급여대장** | 기초 카드 + 발행 이력 (`docs/29`) |
| `/filing/withholding` | `filing/withholding.tsx` | **신고 · 원천세** | confirm·READY·FILED |
| ~~`/payroll/monthly`~~ | 삭제 | — | 폐기 |
| ~~`/payroll/employees`~~ | 삭제 | — | setup 통합 |

## 3-2. 1번 `/filing/withholding` 화면 단계

```text
[진입]
  → setup 미완료? → CTA 「기초자료 등록」→ /payroll/setup
  → prepare (snapshots upsert)
[Step A] CONFIRM_SAME
  → 「이번 달도 지난달과 같나요?」
  → [맞아요] → confirm → Step C
  → [변동 있어요] → Step B
[Step B] EDIT
  → 라인별 수정 (총급여·비과세·지급여부)
  → 체크 「앞으로도 이 값을 기본값으로」 (updateMaster)
  → [확정] → confirm → Step C
[Step C] READY
  → 신고값 카드 + 홈택스 입력 안내
  → [다시 수정] → reopen → Step B
```

## 3-3. 홈 카드 매핑

### 홈 · 급여 (`homeSection: payroll`)

| 항목 | 값 |
|------|-----|
| title | **급여** |
| subtitle | 기초자료 · 발행된 급여대장 |
| setup Stack title | **급여 기초 · 4대보험** |
| route | `/payroll/setup` (+ 발행 목록 `docs/29` §3-2) |
| status | `GET /payroll/setup-status` |
| COMPLETED | `SETUP_DONE` (기초 저장 완료 — **≠ FILED**) |
| 보험 override | `PUT /payroll/snapshots` — `docs/29` **§3-4** |

### 신고 · 원천세 (`filingObligations` — `id: withholding`)

| 항목 | 현재 | 변경 후 |
|------|------|---------|
| route | `/filing/withholding` | 동일 |
| status 소스 | `allConfirmed` only | `GET /payroll/month-status` 전체 |
| SETUP_REQUIRED | (없음) | → setup CTA |
| NEED_CONFIRM | 급여 확인 필요 | prepare/confirm 대기 |
| READY | 홈택스 준비 | filing READY |

### CTA 교차 유도

| 상황 | CTA | 목적지 |
|------|-----|--------|
| 1번인데 setup 미완 | 기초자료 등록 | `/payroll/setup` |
| 3번 SETUP_DONE | (원천세 링크 없음 — 섞지 않음) | — |
| 1번 NEED_CONFIRM | 이번 달 확인하기 | `/filing/withholding` (prepare) |
| 1번 READY | 신고값 보기 | `/filing/withholding` Step C |
| 1번 FILED | 신고 완료 (재진입) | `/filing/withholding` |

**금지:** 홈 급여에서 「원천세 보기」직링크. 원천세·READY 에 급여·보험 **입력 UI** (`docs/29` §0).

### 할일 3 · 급여 비용처리 (`docs/22` §3-1-2, `docs/29`)

| 항목 | 값 |
|------|-----|
| id *(예정)* | `payroll_expense` |
| title | 급여 비용처리 |
| gate | `filingStatus === FILED` |
| 역할 | 발생전표 확인 (편집 없음) |

---

# §4. DB 정리 방침

## 4-1. Schema 변경

```sql
-- employees
ALTER TABLE employees
  ALTER COLUMN default_non_taxable_meal SET DEFAULT 0;

ALTER TABLE employees
  ADD COLUMN setup_saved_at TIMESTAMPTZ;
```

Prisma:

- `defaultNonTaxableMeal @default(0)`
- `setupSavedAt DateTime? @map("setup_saved_at")`

## 4-2. 데이터 마이그레이션

```sql
-- 테스트·기존 행: 200000 기본값 제거
UPDATE employees
SET default_non_taxable_meal = 0
WHERE default_non_taxable_meal = 200000
  AND setup_saved_at IS NULL;

-- setup_saved_at: 기존에 PATCH/POST 된 직원은 마이그레이션 시 now() 또는 NULL 유지
-- NULL 유지 → SETUP_REQUIRED 유도 (사용자가 3번에서 재저장)
```

## 4-3. 신규 생성 기본값

| 경로 | defaultNonTaxableMeal | setupSavedAt |
|------|----------------------|--------------|
| `createForUser` 대표 | 0 | null (3번 첫 저장 전 미완료) |
| lazy 대표 | 0 | null |
| `POST /employees` | body 또는 0 | now() |

## 4-4. 스냅샷 draft 금지

`buildDraftSnapshotFields` 메모리-only 패턴 **제거**.  
`GET snapshots` 는 DB row 없으면 빈 lines + `flowStep` 안내(prepare 필요).

---

# §5. 구현 체크리스트 (코드 착수용)

## Phase 0 — 준비 (본 문서)

- [x] docs/23 갱신
- [x] docs/24 §2 API 계약
- [x] docs/24 §3 라우트·홈
- [x] docs/24 §4 DB 방침
- [x] docs/24 §5 체크리스트
- [x] 사용자 확인
- [x] 상태 3분리 (setupSavedAt / confirmed / READY) 문서 고정

## Phase 1 — DB

- [x] migration: default 0, setup_saved_at
- [x] data migration SQL (200000 → 0, setup_saved_at IS NULL)
- [x] prisma generate

## Phase 2 — Backend

- [x] `GET /payroll/setup-status`
- [x] `POST /payroll/snapshots/prepare`
- [x] `GET/PUT /payroll/snapshots`
- [x] `POST confirm` / `reopen` (snapshots 경로)
- [x] `GET /payroll/month-status` 응답 확장
- [x] employees PATCH/POST → setupSavedAt
- [x] monthly alias (deprecated)
- [x] buildDraftSnapshotFields 제거 (prepare 전용 master 빌드)

## Phase 3 — Mobile

- [x] `payroll/setup.tsx` (카드·뱃지·빈 비과세)
- [x] `filing/withholding.tsx` Step A/B/C
- [x] `monthlyTasks.ts` 3번 매핑
- [x] `home.tsx` 1번·3번 상태 분리
- [x] API client endpoints 갱신
- [x] `/payroll/monthly`, `/payroll/employees` 삭제

## Phase 4 — 출시 전 (별 스프린트)

- [x] 간이세액표 전체 import (`scripts/import-tax-table.mjs` → `tax-table-2024-03` / `tax-table-2026-03`)
- [ ] 대조 테스트·실제 신고자료 검증

## Phase G — 부가세 신고 엔진 (`docs/30`)

- [x] `docs/30` SSoT 확정 (법인 4회·별지21호·bucket·출시 대조·§15 실무 오류 방지)
- [ ] Prisma `VatFiling` + `VatFilingKind` (§2-5)
- [ ] `VatAggregationService` (§3-2, §4-6)
- [ ] `VatCrossProofDuplicateService` (§8)
- [ ] API §11 + `/filing/vat` UI
- [ ] `docs/30` §14 대조 — 2024·2025 실제 신고서 (1)(10)(15)(17)㉰(30) 0원
- [ ] `enabled: true` — **Phase G 대조 통과 후만**

## Phase D — 원천세 범위·진입 게이트 (`docs/27`)

- [x] `docs/27` SSoT 확정 (셀프 가능/범위 밖·연말정산 포함)
- [ ] `GET` eligibility (또는 month-status 확장)
- [ ] `/filing/withholding` 진입 체크리스트·NEED_EXPERT_REVIEW 팝업
- [ ] Employee/Corp 플래그 자동 감지 (해외·공제신고서 등)

## Phase E — 4대보험·급여대장 (`docs/28`)

- [x] `docs/28` SSoT 확정 (KWCC 실무·충돌 점검)
- [x] 요율 + `insurance-calculator` + schema + prepare/netPay (부분)
- [ ] (28-B) 자가운전 등 비과세 수당 필드

## Phase F — 홈 급여대장 · FILED 발행 · 할일 3 (`docs/29`)

- [x] `docs/29` UX SSoT 확정
- [x] 홈 섹션 **급여** + 발행 월별 아카이브 UI
- [x] setup **이번 달 미리보기** 제거
- [x] `monthlyTasks` 할일 3 **급여 비용처리** (order 3·4·5)
- [x] FILED hook: 아카이브 + **3장 발생전표** 자동 생성
- [x] 할일 3: FILED 게이트 + 전표 확인
- [x] reopen: 아카이브·전표 삭제/void
- [x] 할일 4: 급여 상계 ← 할일 3 게이트
- [x] §5-4 지방세 과세기관 (UI·정규화·거래처)

## Phase A — 홈택스 필드 UI (docs/25)

- [x] `docs/25` SSoT 확정
- [x] READY 화면 A01/(4)(5)(6)(10) 홈택스 동일 라벨
- [x] 지방세 분리·부표 없음·연월 메타 안내

## Phase B — FILED·지급연월 (docs/25 §7)

- [x] `WithholdingTaxFilingStatus.FILED` + migration (`filed_at`, `filed_by_user_id`)
- [x] `POST /withholding-tax/:year/:month/filed`
- [x] 신고완료 UI·홈 카드 FILED
- [x] confirm 단계 paymentStatus / paymentDate UI

---

*본 문서 확정 후 Phase 1부터 순차 구현.*
