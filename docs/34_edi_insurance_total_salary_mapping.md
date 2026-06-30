# 34. EDI 보수총액신고(10601) — 필드 매핑 · UI 안내

> **상태**: 2026-06-02 — 사용자 캡처(`docs/assets/edi-insurance-total-salary/`) + 고용·산재 토탈서비스 화면 기준.  
> **관련**: `docs/03` §6, `docs/33` (근로 지급명세 동형), `docs/29` (FILED 급여대장)  
> **구현**: `insurance-total-salary-edi-payload.util.ts`, `InsuranceTotalSalaryEdiReadyCard.tsx`

---

## 0. 확정 원칙

| # | 원칙 |
|---|------|
| 1 | READY 화면은 **EDI 한글 라벨 + 값**만 보여준다. |
| 2 | **입력 SSoT** = FILED **발행 급여대장** 연간 합산. 신고 화면은 **편집 없음**. |
| 3 | EDI **조작법·메뉴 경로 튜토리얼**은 앱에 넣지 않는다. |
| 4 | 앱에 없는 값(주민번호·부과부호 등)은 「EDI에서 입력」 또는 footnote로 처리한다. |

---

## 1. 신고 기본 (10601 헤더)

| EDI 라벨 | 앱 안내값 |
|----------|-----------|
| 보수총액신고 | 보수총액신고 (10601) |
| 보험년도 | `fiscalYearLabel` (예: 2025년) |
| 작성방식 | 화면입력 |
| 합산 근거 | FILED 급여대장 N개월 |

**캡처**: `slide-01-header.png`

사업장관리번호·작성자·연락처는 사업장 정보 — 앱 미제공.

---

## 2. 일반근로자(일반예술인) — 직원별 (MVP 핵심)

| EDI 라벨 | 스타트텍스 소스 | 비고 |
|----------|-----------------|------|
| 성명 | `Employee.name` | EDI 대상자와 성명 대조 |
| 주민(외국인) 등록번호 | **EDI에서 입력** | 앱 미저장 |
| (산재) 연간보수총액 | 연간 `grossSalary` | |
| (고용)실업급여 연간보수총액 | 위와 동일 | 상용직 MVP |
| (고용)고용안정·직업능력 연간보수총액 | 위와 동일 | 상용직 MVP |
| 산재/고용 취득일(전입일) | `hiredAt` | 있을 때만 |
| 산재/고용 전보일(전출일) | `terminatedAt` | 귀속연도 중도퇴사만 |

**캡처**: `slide-02-general-workers.png`, `slide-03-table-columns.png`, `slide-05-employment-columns.png`

**MVP 제외 (EDI 대상자 목록·해당 없으면 생략):**

- 부과부호 구분, 건설·벌목업 근무이력자, 종사자코드
- 자활근로자·노조전임자 표
- 산재고용정보 미신고 외국인
- 매월 말일 일용근로자 수 (1~12월)
- 정산보험료 일시납·과납보험료 (`slide-06-submit.png`)

---

## 3. 일용·초단시간·합계

| EDI 라벨 | 스타트텍스 |
|----------|------------|
| 일반근로자 수 | `employeeCount` |
| 일반근로자 보수총액 합계 | `totals.totalSalary` |
| 일용근로자 — 산재보험 연간보수총액 | `dailyWorkerTotal` (MVP 0) |
| 일용근로자 — 고용보험 연간보수총액 | `dailyWorkerTotal` (MVP 0) |
| 월 60시간 미만 — 산재보험 연간보수총액 | `under60HourTotal` (MVP 0) |

**캡처**: `slide-04-daily-shorttime.png`

근로자 0명: EDI **「보수총액신고 대상근로자 없음」** 체크 후 접수.

---

## 4. 캡처 자산

| 파일 | 내용 |
|------|------|
| `slide-01-header.png` | 10601 헤더 — 보험년도·사업장 |
| `slide-02-general-workers.png` | 일반근로자 표·대상자 다운로드 |
| `slide-03-table-columns.png` | 산재/고용 열 헤더 |
| `slide-04-daily-shorttime.png` | 일용·60h·월말 인원 |
| `slide-05-employment-columns.png` | 고용 실업급여·고용안정 열 |
| `slide-06-submit.png` | 일시납·접수 버튼 |

---

## 5. 상태 저장

| 단계 | DB |
|------|-----|
| prepare | `InsuranceTotalSalaryFiling` READY + `ediPayload` JSON |
| markFiled | status FILED, `filedAt`, optional `receiptNumber` |

결산/세무사 인계용으로 **신고 완료 시점 payload 스냅샷**이 고정된다.
