# 04_data_logic_spec.md

# 스타트텍스 데이터/로직 설계서

---

# 1. 문서 목적

본 문서는 스타트텍스 MVP의:

- 데이터 구조
- 데이터 흐름
- 회계 확정 로직
- 신고 연결 구조
- 결산 연결 구조
- 범위 밖 이벤트 감지
- 세무조정 연결

을 정의한다.

이 문서는:

- 백엔드
- 데이터베이스
- 회계 엔진
- 신고 엔진
- 결산 엔진

구현의 기준 문서다.

---

# 2. 핵심 데이터 철학

## 2-1. 모든 데이터는 연결된다

스타트텍스의 핵심은:

```text
데이터 누적
→ 회계 확정
→ 신고값 생성
→ 접수증 저장
→ 결산 연결
```

이다.

---

## 2-2. 데이터는 단계별 상태를 가진다

모든 데이터는:

| 단계 |
|---|
| 원자료(RAW) |
| 검토 필요(NEED_REVIEW) |
| 사용자 확정(USER_CONFIRMED) |
| 회계 확정(ACCOUNTING_CONFIRMED) |
| 신고 반영(FILED_CONNECTED) |
| 결산 반영(CLOSING_CONNECTED) |

상태 흐름을 가진다.

---

# 3. 데이터 계층 구조

| 계층 | 역할 |
|---|---|
| 원자료 데이터 | 업로드된 원천 거래 |
| 확정 회계데이터 | 계정과목/부가세 확정 |
| 신고값 데이터 | 홈택스/공단 입력값 |
| 접수증 데이터 | 신고 완료 증빙 |
| 결산 데이터 | 세무조정 및 법인세 |

---

# 4. 원자료 데이터 구조

# 목적

사용자가 업로드한 실제 원천 데이터를 저장.

---

# 4-1. transaction_raw

거래 원자료.

## 주요 데이터

| 필드 |
|---|
| transaction_id |
| corporation_id |
| transaction_date |
| merchant_name |
| amount |
| vat_amount |
| source_type |
| source_file_id |
| transaction_status |
| uploaded_at |

---

## source_type

| 값 |
|---|
| HOMETAX_EXCEL |
| CARD_CSV |
| BANK_CSV |
| CASH_RECEIPT |
| MANUAL_INPUT |

---

## transaction_status

| 상태 |
|---|
| RAW |
| NEED_REVIEW |
| USER_CONFIRMED |
| ACCOUNTING_CONFIRMED |

---

# 4-2. payroll_raw

급여 원자료.

| 필드 |
|---|
| payroll_id |
| employee_id |
| salary_month |
| gross_salary |
| non_taxable_amount |
| withholding_tax |
| local_tax |
| payroll_payment_status |
| confirmed |

---

## payroll_payment_status

| 상태 | 의미 |
|---|---|
| PAID | 실제 지급 완료 |
| ACCRUED_UNPAID | 미지급비용 계상 |

---

## 핵심 원칙

```text
ACCRUED_UNPAID 상태라도
해당 귀속월 원천세 신고값에는 반드시 포함한다.
```

실지급 여부는:

- 현금흐름
- 미지급비용 잔액

에만 영향을 준다.

---

# 4-3. corporate_meta_profile

법인의 전역 메타 정보.

모든 신고서 헤더 및 세무조정 룰셋의 기본 참조값.

| 필드 |
|---|
| corporation_id |
| business_registration_number |
| corporate_registration_number |
| corporation_type |
| main_industry_code |
| business_type |
| business_item |
| fiscal_year_start |
| fiscal_year_end |

---

## 핵심 역할

- 법인세 신고서 헤더
- 부가세 신고서 헤더
- 업종별 세무조정
- 감면 룰셋 파라미터
- 수입금액 검증 기준

---

# 4-4. uploaded_statement_snapshot

중간 가입/이어하기용 스냅샷 데이터.

| 필드 |
|---|
| snapshot_id |
| snapshot_month |
| uploaded_type |
| summary_amount |
| source_file_id |

---

# 5. 확정 회계데이터 구조

# 목적

원자료를:

- 계정과목
- 부가세 속성
- 복식부기

로 확정.

---

# 5-1. accounting_ledger

확정 회계데이터.

| 필드 |
|---|
| ledger_id |
| transaction_id |
| account_title |
| vat_status |
| debit_account |
| credit_account |
| accounting_confirmed |

---

# 5-2. vat_status

| 상태 |
|---|
| DEDUCTIBLE |
| NON_DEDUCTIBLE |
| EXEMPT |
| ZERO_RATED |
| OUT_OF_SCOPE |

---

# 5-3. account_title

MVP 핵심 계정과목.

| 계정과목 |
|---|
| 급여 |
| 제수당 |
| 잡급 |
| 퇴직급여 |
| 지급임차료 |
| 수도광열비 |
| 통신비 |
| 사무용품비 |
| 여비교통비 |
| 지급수수료 |
| 복리후생비 |
| 광고선전비 |
| 도서인쇄비 |
| 접대비 |
| 세금과공과 |
| 차량유지비 |
| 지급이자 |
| 잡비 |
| 비품 |
| 감가상각비 |
| 가수금 |
| 미지급비용 |
| 미지급세금 |
| 선납세금 |

---

# 6. 자산 데이터 구조

# 6-1. asset_ledger

고정자산 관리.

| 필드 |
|---|
| asset_id |
| acquisition_date |
| asset_type |
| acquisition_amount |
| depreciation_method |
| useful_life |
| accumulated_depreciation |
| prepaid_corporate_tax |

---

## 핵심 역할

```text
감가상각
+
선납세금 관리
```

---

## prepaid_corporate_tax

은행 이자 등에서 원천징수된 법인세 누적액.

법인세 신고서:

```text
기납부세액
원천납부세액
```

으로 매핑.

---

# 7. 신고값 데이터 구조

# 목적

홈택스/공단 입력값 저장.

---

# 7-1. withholding_tax_filing

원천세 신고값.

| 필드 |
|---|
| filing_id |
| filing_month |
| total_salary |
| non_taxable_total |
| withholding_tax_total |
| local_tax_total |
| filing_status |

---

# 7-2. vat_filing

부가세 신고값.

| 필드 |
|---|
| vat_filing_id |
| vat_period |
| sales_vat |
| deductible_input_vat |
| nondeductible_vat |
| payable_vat |
| filing_status |

---

# 7-3. payment_statement_filing

지급명세서 데이터.

| 필드 |
|---|
| statement_id |
| statement_type |
| target_period |
| total_payment |
| withholding_tax |
| filing_status |

---

# 7-4. insurance_total_salary_filing

보수총액 신고값.

| 필드 |
|---|
| insurance_filing_id |
| fiscal_year |
| total_salary |
| daily_worker_total |
| under60hour_total |
| filing_status |

---

# 8. 접수증 데이터 구조

# 목적

실제 신고 완료 증빙 저장.

---

# 8-1. filing_receipt

| 필드 |
|---|
| receipt_id |
| filing_type |
| filing_period |
| receipt_number |
| receipt_file |
| uploaded_at |

---

# 9. 급여 축 데이터 흐름

```text
급여 원자료
→ monthly_payroll_snapshot
→ 원천세 신고값
→ 지급명세서
→ 보수총액
→ 결산 연결
```

---

# 9-1. monthly_payroll_snapshot

월별 급여 확정 스냅샷.

| 필드 |
|---|
| snapshot_id |
| employee_id |
| salary_month |
| gross_salary |
| non_taxable_amount |
| withholding_tax |
| local_tax |
| payroll_payment_status |
| confirmed |

---

## 핵심 역할

결산 시:

```text
연간 급여 누적 기준 데이터
```

로 사용.

---

# 10. 거래 축 데이터 흐름

```text
거래자료 업로드
→ 자동분류
→ 회계확정
→ 부가세 연결
→ 결산 연결
```

---

# 10-1. 거래 흐름 상태

| 상태 | 의미 |
|---|---|
| RAW | 업로드 직후 |
| NEED_REVIEW | 사용자 확인 필요 |
| USER_CONFIRMED | 사용자 확정 |
| ACCOUNTING_CONFIRMED | 회계 확정 |
| VAT_CONNECTED | 부가세 연결 |
| CLOSING_CONNECTED | 결산 연결 |

---

# 11. 자동분류 엔진 구조

# 처리 순서

```text
원자료 업로드
→ 화이트리스트 검사
→ 블랙리스트 검사
→ 그레이리스트 질문
→ 계정과목 확정
→ 부가세 속성 확정
→ 복식부기 생성
```

---

# 12. 부가세 처리 구조

# 핵심 원칙

거래별 부가세 상태를 저장.

예:

| 거래 | 상태 |
|---|---|
| AWS | DEDUCTIBLE |
| 접대비 식사 | NON_DEDUCTIBLE |
| 해외 광고 | ZERO_RATED |
| 도서 | EXEMPT |

---

# 13. 범위 밖 이벤트 감지

# 목적

셀프결산 불가 상태 자동 감지.

---

# 13-1. out_of_scope_event

| 필드 |
|---|
| event_id |
| event_type |
| detected_month |
| detected_reason |
| blocking_level |

---

# 13-2. 핵심 이벤트

| 이벤트 |
|---|
| 투자유치 |
| RCPS |
| SAFE |
| 해외매출 |
| 외화평가 |
| 복잡 재고 |
| 특수관계자 거래 |
| 금융투자 |
| 복잡 차량 |
| 가지급금 |

---

# 14. 결산 가능 상태값

| 상태 |
|---|
| AVAILABLE |
| NEED_DATA_COMPLETION |
| NEED_EXPERT_REVIEW |
| BLOCKED |

---

# 14-1. AVAILABLE

조건:

- 범위 밖 이벤트 없음
- 데이터 누락 없음
- 거래 검토 완료
- 신고 누락 없음

---

# 14-2. NEED_DATA_COMPLETION

다음 조건 중 하나라도 만족 시:

```text
NEED_DATA_COMPLETION
```

상태로 전환.

| 조건 |
|---|
| transaction_status == RAW 거래 존재 |
| transaction_status == NEED_REVIEW 거래 존재 |
| monthly_payroll_snapshot.confirmed == false 월 존재 |
| 업로드된 12월31일 은행 기말잔액과 확정 회계데이터 보통예금 잔액 불일치 |
| 신고값 데이터는 존재하나 접수증/신고완료 상태 누락 |
| 자산 후보 거래가 USER_CONFIRMED 되지 않음 |

---

## 핵심 목적

결산 엔진 진입 전:

- 누락 데이터
- 미확정 거래
- 잔액 불일치

차단.

---

# 14-3. NEED_EXPERT_REVIEW

조건:

- 범위 밖 이벤트 존재

---

# 15. 결산 엔진 구조

# 핵심 철학

```text
범위 밖 이벤트 없음
+
확정 데이터만 존재
```

일 때만 결산 엔진 진입.

---

# 15-1. 결산 처리 순서

```text
확정 회계데이터 집계
→ 세무조정 룰 적용
→ 법인세 계산
→ 기납부세액 차감
→ 최종 신고값 생성
```

---

# 15-2. 세무조정 룰

| 항목 |
|---|
| 감가상각 |
| 접대비 불공제 |
| 부가세 불공제 |
| 원천납부세액 |
| 가수금 |
| 지급이자 |
| 결손금 |
| 미지급비용 |
| 선납세금 |

---

# 16. 결산 연결 데이터

| 데이터 |
|---|
| 부가세 신고값 |
| 원천세 신고값 |
| 지급명세서 |
| 보수총액 |
| 자산 |
| 감가상각 |
| 미지급비용 |
| 선납세금 |

---

# 17. 중간 가입/이어하기 구조

# 목적

세무사 사용 중이던 법인의:

```text
마지막 마감 상태
```

를 이어받기 위함.

---

# 17-1. 이어받는 데이터

| 데이터 |
|---|
| 직전 원천세 신고값 |
| 직전 부가세 신고값 |
| 직원 상태 |
| 자산 상태 |
| 가수금 잔액 |
| 미지급비용 |
| 미지급세금 |
| 선납세금 |

---

# 17-2. prepaid_tax_ledger

은행 이자 등에서 원천징수된 법인세 누적 데이터.

| 필드 |
|---|
| prepaid_corporate_tax |
| source_bank_name |
| income_type |
| withholding_date |
| fiscal_year |

---

## 핵심 역할

```text
법인세 신고서 기납부세액
(원천납부세액)
```

으로 연결.

---

# 18. 신고 접수증 역할

접수증은:

```text
신고 완료 증빙
```

이다.

핵심 계산 데이터가 아니다.

---

# 19. 핵심 설계 원칙

# 결산은 판단 AI가 아니다

결산은:

```text
범위 제한
+
확정 데이터
+
정의된 세무조정 룰
```

기반 계산 엔진이다.

---

# 핵심 3원칙

| 원칙 |
|---|
| 범위 밖 이벤트 감지 |
| 범위 안 데이터 정확 누적 |
| 정의된 세무조정 룰 적용 |

---

# 최종 구조

```text
원자료
→ 회계확정
→ 신고값
→ 접수증
→ 결산
→ 법인세 신고값
```

