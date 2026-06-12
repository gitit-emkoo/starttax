# 08_validation_error_rules.md

# 스타트텍스 Validation / Error Rules 설계서

---

# 1. 문서 목적

본 문서는 스타트텍스 MVP에서 데이터가 잘못 흐르거나, 신고값이 틀어지거나, 결산 엔진이 잘못 진입하는 것을 막기 위한 Validation / Error Rules를 정의한다.

이 문서는 다음 구현의 기준이다.

- API 요청 검증
- 데이터 상태 검증
- 파일 업로드 검증
- 거래 확정 검증
- 신고값 생성 전 검증
- 결산 진입 전 검증
- 범위 밖 이벤트 차단
- 상품 게이트 차단
- 사용자 오류 메시지

---

# 2. 핵심 원칙

## 2-1. 상태 우회 금지

스타트텍스의 모든 데이터는 아래 상태 흐름을 따라야 한다.

```text
RAW
→ NEED_REVIEW
→ USER_CONFIRMED
→ ACCOUNTING_CONFIRMED
→ FILED_CONNECTED
→ CLOSING_CONNECTED
```

어떤 API도 이 흐름을 우회할 수 없다.

예:

```text
RAW 거래
→ 바로 CLOSING_CONNECTED 불가
```

---

## 2-2. 결산 엔진은 확정 데이터만 사용한다

결산 엔진은 다음 상태의 데이터만 사용한다.

- ACCOUNTING_CONFIRMED
- FILED_CONNECTED
- CLOSING_CONNECTED

다음 상태가 하나라도 남아 있으면 결산 진입 불가.

- RAW
- NEED_REVIEW
- USER_CONFIRMED 중 회계전표 미생성

---

## 2-3. 앱은 사용자의 실수를 조용히 넘기지 않는다

앱은 다음 상황을 반드시 잡아야 한다.

- 미확정 거래
- 미완료 신고
- 접수증 누락
- 부가세 불공제 누락
- 접대비 증빙 위반
- 차량비용 위험
- 범위 밖 이벤트
- 기말 잔액 불일치
- 중간 가입 데이터 누락

---

# 3. 공통 Error 응답 구조

## 3-1. Error Response

```json
{
  "success": false,
  "error": {
    "code": "ERROR_CODE",
    "message": "사용자에게 보여줄 메시지",
    "detail": {
      "field": "문제 필드",
      "reason": "구체 사유"
    }
  }
}
```

---

# 4. 공통 Error Code

| code | 의미 |
|---|---|
| VALIDATION_ERROR | 일반 검증 실패 |
| INVALID_STATE_TRANSITION | 상태 흐름 위반 |
| FILE_PARSE_FAILED | 파일 파싱 실패 |
| UNSUPPORTED_FILE_FORMAT | 지원하지 않는 파일 형식 |
| REQUIRED_DATA_MISSING | 필수 데이터 누락 |
| NEED_REVIEW_EXISTS | 검토 필요 거래 존재 |
| RAW_TRANSACTION_EXISTS | RAW 거래 존재 |
| PAYROLL_NOT_CONFIRMED | 급여 미확정 |
| FILING_NOT_COMPLETED | 신고 미완료 |
| RECEIPT_MISSING | 접수증 누락 |
| BANK_BALANCE_MISMATCH | 은행 기말잔액 불일치 |
| VAT_RULE_CONFLICT | 부가세 룰 충돌 |
| ENTERTAINMENT_VIOLATION | 접대비 증빙 위반 |
| VEHICLE_LOCK_TRIGGERED | 차량비용 결산 락 |
| OUT_OF_SCOPE_EVENT_DETECTED | 범위 밖 이벤트 감지 |
| CLOSING_NOT_AVAILABLE | 셀프결산 불가 |
| SUBSCRIPTION_REQUIRED | 결제 권한 없음 |
| CLOSING_ADDON_REQUIRED | 결산 추가 결제 필요 |

---

# 5. 상태 전환 Validation

## 5-1. 허용 상태 전환

| 현재 상태 | 다음 상태 |
|---|---|
| RAW | NEED_REVIEW |
| RAW | USER_CONFIRMED |
| NEED_REVIEW | USER_CONFIRMED |
| USER_CONFIRMED | ACCOUNTING_CONFIRMED |
| ACCOUNTING_CONFIRMED | FILED_CONNECTED |
| FILED_CONNECTED | CLOSING_CONNECTED |

---

## 5-2. 금지 상태 전환

| 금지 전환 | 이유 |
|---|---|
| RAW → ACCOUNTING_CONFIRMED | 사용자 확인 또는 자동 확정 필요 |
| RAW → FILED_CONNECTED | 회계 확정 전 신고 연결 불가 |
| NEED_REVIEW → FILED_CONNECTED | 검토 필요 상태 신고 연결 불가 |
| USER_CONFIRMED → CLOSING_CONNECTED | 회계전표 생성 전 결산 연결 불가 |
| ACCOUNTING_CONFIRMED → CLOSING_CONNECTED | 신고 연결 확인 전 결산 연결 불가 |

---

## 5-3. 상태 전환 오류

```json
{
  "code": "INVALID_STATE_TRANSITION",
  "message": "아직 확정되지 않은 데이터는 다음 단계로 이동할 수 없습니다."
}
```

---

# 6. 파일 업로드 Validation

## 6-1. 허용 파일 형식

| 자료 | 허용 형식 |
|---|---|
| 홈택스 거래자료 | xlsx, csv |
| 카드 사용내역 | csv, xlsx |
| 계좌 거래내역 | csv, xlsx |
| 급여대장 | xlsx |
| 신고 접수증 | pdf, jpg, png |
| 기존 세무사 자료 | pdf, xlsx |

---

## 6-2. 금지 파일 형식

| 형식 | 처리 |
|---|---|
| hwp | MVP 미지원 |
| zip 내부 암호파일 | 미지원 |
| 이미지 캡처만 있는 거래자료 | 관리자 검토 필요 |
| 컬럼 없는 PDF 거래자료 | 관리자 검토 필요 |

---

## 6-3. 파일 파싱 실패

조건:

- 필수 컬럼 없음
- 날짜 파싱 실패
- 금액 파싱 실패
- 거래처명 없음
- 중복 파일 가능성 있음
- 지원하지 않는 양식

Error:

```json
{
  "code": "FILE_PARSE_FAILED",
  "message": "파일을 읽을 수 없습니다. 앱에서 안내한 방식으로 다시 다운로드해 업로드해주세요."
}
```

---

## 6-4. 중복 업로드 방지

같은 기간, 같은 자료유형, 같은 총액/행수가 이미 존재하면 중복 후보로 표시한다.

```text
same corporation_id
+ same source_type
+ same period
+ same total_amount
+ same row_count
→ duplicate_upload_candidate
```

사용자 선택:

- 기존 파일 유지
- 새 파일로 교체
- 둘 다 보관

---

# 7. 거래 데이터 Validation

## 7-1. 거래 필수값

거래는 최소 아래 값이 있어야 한다.

| 필드 |
|---|
| transaction_date |
| merchant_name |
| amount |
| source_type |
| corporation_id |

없으면 RAW 상태로 저장하되 NEED_REVIEW로 전환한다.

---

## 7-2. 금액 검증

| 조건 | 처리 |
|---|---|
| amount == 0 | NEED_REVIEW |
| amount < 0 | 환불/취소 후보 |
| vat_amount > amount | 오류 |
| vat_amount 없음 | 증빙유형 기준 재계산 또는 NEED_REVIEW |

---

## 7-3. 검토 필요 거래 존재 시

조건:

```text
transaction_status == NEED_REVIEW
```

이 1건이라도 있으면:

```text
closing_status = NEED_DATA_COMPLETION
```

결산 진입 차단.

---

## 7-4. RAW 거래 존재 시

조건:

```text
transaction_status == RAW
```

이 1건이라도 있으면:

```text
closing_status = NEED_DATA_COMPLETION
```

---

# 8. 계정과목 / 세무속성 Validation

## 8-1. 계정과목 미확정

조건:

```text
account_title == null
```

처리:

```text
transaction_status = NEED_REVIEW
```

---

## 8-2. 부가세 상태 미확정

조건:

```text
vat_status == null
```

처리:

```text
transaction_status = NEED_REVIEW
```

---

## 8-3. 계정과목과 vat_status 충돌

| 계정과목 | 허용 vat_status |
|---|---|
| 접대비 | NON_DEDUCTIBLE |
| 도서인쇄비_도서 | EXEMPT |
| 해외광고비 | ZERO_RATED / OUT_OF_SCOPE |
| 비영업용 승용차 | NON_DEDUCTIBLE |
| 사무용품비 | DEDUCTIBLE / NON_DEDUCTIBLE |
| 복리후생비 | DEDUCTIBLE / NON_DEDUCTIBLE |

충돌 시:

```json
{
  "code": "VAT_RULE_CONFLICT",
  "message": "이 거래의 부가세 처리 상태가 계정과목 규칙과 맞지 않습니다."
}
```

---

# 9. 접대비 Validation

## 9-1. 접대비 기본 룰

계정과목이 접대비이면 기본 부가세 상태는:

```text
NON_DEDUCTIBLE
```

이다.

---

## 9-2. 접대비 3만원 초과 증빙 위반

조건:

```text
account_title == 접대비
AND amount > 30000
AND proof_type IN (대표자개인카드, 일반영수증, 증빙없음)
```

처리:

```text
vat_status = NON_DEDUCTIBLE
tax_adjustment_trigger = ENTERTAINMENT_VIOLATION
```

결산 시:

```text
손금불산입 후보
```

로 격리.

---

## 9-3. 사용자 안내

```text
3만원을 초과한 거래처 접대비는 법인카드나 적격증빙이 필요합니다.
현재 증빙으로는 세무조정 대상이 될 수 있어요.
```

---

# 10. 차량비용 Validation

## 10-1. 차량 등록 시 결산 락

조건:

```text
법인 소유 차량 등록
OR 리스 차량 등록
OR 렌트 차량 등록
```

처리:

```text
closing_status = NEED_EXPERT_REVIEW
error_code = VEHICLE_LOCK_TRIGGERED
```

---

## 10-2. 차량유지비 누적액 초과

조건:

```text
vehicle_expense_annual_total > 15000000
```

처리:

```text
closing_status = NEED_EXPERT_REVIEW
```

---

## 10-3. 사용자 안내

```text
업무용 승용차 관련 비용은 세무조정이 복잡해 전문가 검토가 필요합니다.
정기신고와 자료 정리는 계속 가능하지만, 올해 결산은 전문가 검토로 진행해주세요.
```

---

# 11. 수기 증빙 Validation

## 11-1. 종이 세금계산서

조건:

```text
proof_type == PAPER_TAX_INVOICE
```

필수값:

| 필드 |
|---|
| 공급자 사업자번호 |
| 공급가액 |
| 부가세 |
| 작성일자 |
| 품목 |

없으면 NEED_REVIEW.

처리:

```text
vat_status = DEDUCTIBLE
vat_report_section = 전자 외 매입
```

---

## 11-2. 간이영수증/일반영수증

조건:

```text
proof_type == SIMPLE_RECEIPT
```

처리:

```text
vat_status = NON_DEDUCTIBLE
expense_recognition = true
```

즉:

```text
부가세 공제 불가
손익계산서 비용 반영 가능
```

---

# 12. 급여 Validation

## 12-1. 월 급여 미확정

조건:

```text
monthly_payroll_snapshot.confirmed == false
```

해당 월이 하나라도 있으면:

```text
closing_status = NEED_DATA_COMPLETION
```

---

## 12-2. 미지급 급여

조건:

```text
payroll_payment_status == ACCRUED_UNPAID
```

처리:

```text
원천세 신고값 포함
미지급비용 계상
```

금지:

```text
미지급 상태라는 이유로 원천세 신고값에서 제외하면 안 됨
```

---

## 12-3. 급여와 원천세 신고값 불일치

조건:

```text
monthly_payroll_snapshot 총합
!=
withholding_tax_filing.total_salary
```

처리:

```text
NEED_DATA_COMPLETION
```

---

# 13. 신고값 Validation

## 13-1. 신고값 생성 전 검증

신고값 생성 전 아래 조건을 확인한다.

| 신고 | 필수 검증 |
|---|---|
| 원천세 | 급여 스냅샷 확정 |
| 부가세 | 거래 ACCOUNTING_CONFIRMED |
| 지급명세서 | 지급 트리거 확정 |
| 보수총액 | 연간 급여 누적 확정 |

---

## 13-2. 접수증 누락

신고값은 있는데 접수증이 없거나 사용자가 신고완료를 표시하지 않은 경우:

```text
closing_status = NEED_DATA_COMPLETION
```

단, 사용자가 “신고 완료했지만 접수증은 나중에 업로드”를 선택할 수 있다.

이 경우:

```text
filing_status = USER_DECLARED_FILED
receipt_status = MISSING
```

으로 저장하고 결산 전 다시 확인한다.

---

# 14. 은행 잔액 Validation

## 14-1. 기말 잔액 검증

조건:

```text
업로드된 12월 31일 은행 기말잔액
!=
확정 회계데이터의 보통예금 잔액
```

처리:

```text
closing_status = NEED_DATA_COMPLETION
error_code = BANK_BALANCE_MISMATCH
```

---

## 14-2. 허용 차이

MVP에서는 다음 기준을 둔다.

```text
차이금액 <= 100,000원
```

이면 사용자가 사유를 입력하고 조정 후보로 보관할 수 있다.

단, 자동으로 결산에 반영하지 않는다.

사용자 선택:

- 수수료/이자 누락
- 입출금 누락
- 확인 필요

---

## 14-3. 사용자 안내

```text
앱의 장부상 보통예금 잔액과 실제 통장 잔액이 다릅니다.
결산 전 차이를 확인해야 합니다.
```

---

# 15. 선납세금 Validation

## 15-1. 은행 이자 원천징수세액

조건:

```text
prepaid_corporate_tax exists
```

처리:

```text
법인세 신고서 기납부세액으로 연결
```

---

## 15-2. 선납세금 누락 가능성

은행 이자수익은 있는데 원천징수세액이 없으면:

```text
NEED_REVIEW
```

---

# 16. 범위 밖 이벤트 Validation

## 16-1. 범위 밖 이벤트 목록

다음 이벤트 발생 시:

```text
closing_status = NEED_EXPERT_REVIEW
```

| 이벤트 |
|---|
| 투자유치 |
| 증자 |
| RCPS |
| SAFE |
| 전환사채 |
| 해외매출 |
| 외화거래 |
| 제조원가 |
| 복잡 재고 |
| 부동산 임대수입 |
| 가지급금 |
| 특수관계자 거래 |
| 법인 금융투자 |
| 업무용 승용차 |
| 차량 리스/렌트 |
| 기부금 |
| 복잡 세액공제/감면 |
| 대손금/채권포기 |
| 퇴직연금/임원퇴직금 복잡 케이스 |

---

## 16-2. 이벤트 감지 후 처리

```text
out_of_scope_event 생성
closing_status = NEED_EXPERT_REVIEW
정기신고 기능 유지
셀프결산 차단
```

---

# 17. 결산 진입 Validation

## 17-1. 결산 시작 전 필수 조건

```text
closing_status == AVAILABLE
subscription_permission == ENABLED
final_user_confirmation == true
```

---

## 17-2. 하나라도 실패 시

| 실패 조건 | 처리 |
|---|---|
| closing_status == NEED_DATA_COMPLETION | 자료 보완 화면 |
| closing_status == NEED_EXPERT_REVIEW | 전문가 검토 안내 |
| subscription_permission == false | 결제 게이트 |
| final_user_confirmation == false | 최종 확인 모달 |

---

# 18. 상품 게이트 Validation

## 18-1. 정기신고 상품 사용자

조건:

```text
subscription_plan == REGULAR_ONLY
AND closing_status == AVAILABLE
```

처리:

```text
CLOSING_ADDON_REQUIRED
```

---

## 18-2. 통합상품 사용자

조건:

```text
subscription_plan == REGULAR_PLUS_CLOSING
AND closing_status == AVAILABLE
```

처리:

```text
셀프결산 진입 가능
```

---

## 18-3. 범위 밖 이벤트 존재

상품과 관계없이:

```text
closing_status = NEED_EXPERT_REVIEW
```

결산 추가 결제 게이트를 노출하지 않는다.

---

# 19. 사용자 메시지 원칙

## 19-1. 사용자에게 기술 오류를 그대로 노출하지 않는다

나쁜 메시지:

```text
INVALID_STATE_TRANSITION
```

좋은 메시지:

```text
아직 확정되지 않은 거래가 있어 다음 단계로 이동할 수 없어요.
```

---

## 19-2. 결산 불가 표현 금지

나쁜 메시지:

```text
결산 불가입니다.
```

좋은 메시지:

```text
올해 결산은 전문가 검토가 필요한 상태예요.
자료는 앱이 정리해드릴게요.
```

---

# 20. 최종 핵심 요약

| 검증 영역 | 핵심 |
|---|---|
| 상태 흐름 | 우회 금지 |
| 거래 | RAW/NEED_REVIEW 차단 |
| 급여 | 미확정 월 차단 |
| 신고 | 접수증/완료 상태 확인 |
| 부가세 | 계정과목과 vat_status 충돌 차단 |
| 접대비 | 3만원 초과 증빙 위반 격리 |
| 차량 | 업무용 승용차 전문가 검토 |
| 수기증빙 | 종이 세금계산서/간이영수증 분리 |
| 은행잔액 | 기말 보통예금 검증 |
| 결산 | AVAILABLE일 때만 진입 |
| 상품 | 권한은 게이트만 제어 |
