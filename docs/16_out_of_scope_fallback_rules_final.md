# 16_out_of_scope_fallback_rules.md

# 스타트텍스 범위밖 이벤트 및 Fallback 회계처리 엔진 정의서

---

# 1. 문서 목적

본 문서는 스타트텍스 MVP에서 **범위밖 이벤트(Out-of-Scope Event)**와 **미예상 거래 Fallback 회계처리**를 어떻게 처리할지 정의한다.

이 문서는 다음 구현의 기준이다.

- 범위밖 이벤트 감지
- 예상된 범위밖 이벤트별 임시계정 처리
- 미예상 범위밖 거래의 최종 방어계정 처리
- out_of_scope_event 저장 구조
- Closing Gate 연동
- 전문가 검토 연결
- 세무사용 자료 내보내기
- 시스템 중단 방지

---

# 2. 핵심 철학

## 2-1. 스타트텍스는 거래를 버리지 않는다

스타트텍스의 절대 원칙은 다음과 같다.

```text
모든 거래는 반드시 저장된다.
모든 거래는 반드시 상태를 가진다.
모든 거래는 반드시 계정을 가진다.
모든 거래는 반드시 결산 가능/불가능 상태를 가진다.
```

거래가 앱이 예상하지 못한 형태로 들어와도 시스템은 멈추지 않는다.

---

## 2-2. 결산불가 ≠ 회계처리불가

범위밖 이벤트가 발생해도 다음은 계속 가능해야 한다.

- 거래 저장
- 원자료 보관
- 자동분류 또는 임시분류
- 복식부기 전표 생성
- 자료 누적
- 정기신고 준비
- 세무사용 자료 패키지 생성

차단되는 것은 오직 다음이다.

```text
셀프결산 엔진 진입
```

---

## 2-3. 범위밖 거래도 기타비용/기타이익으로 뭉개지 않는다

예상 가능한 범위밖 거래는 반드시 **이벤트별 임시계정**으로 저장한다.

잘못된 처리:

```text
투자금 → 잡이익
SAFE → 기타수익
외화거래 → 잡비
복잡재고 → 기타비용
```

올바른 처리:

```text
투자금 → 임시자본거래 / 투자유치금
SAFE → 임시전환증권 / SAFE
외화거래 → 임시해외거래
복잡재고 → 임시재고자산
```

---

# 3. 거래 분류의 최종 3단계 구조

모든 거래는 반드시 아래 3개 중 하나로 들어간다.

| 구분 | 의미 | 회계처리 | 셀프결산 |
|---|---|---|---|
| 범위 안 정상계정 | 스타트텍스가 지원하는 일반 거래 | 정상 계정 처리 | 가능 |
| 예상된 범위밖 임시계정 | 스타트텍스가 미리 정의한 범위밖 이벤트 | 임시계정 처리 | 불가 |
| 미예상 범위밖 최종 방어계정 | 기존 룰과 예상 범위밖 이벤트 어디에도 맞지 않는 거래 | 기타확인필요 처리 | 불가 |

---

# 4. 범위 안 정상계정 처리

범위 안 거래는 11~15번 문서 기준으로 정상 처리한다.

예:

| 거래 | 계정 처리 | 결산 |
|---|---|---|
| 식당 30,000원 | 복리후생비 / 식대 | 가능 |
| 스타벅스 8,000원 | 복리후생비 / 간식대 | 가능 |
| AWS | 지급수수료 / 서버비 | 가능 |
| Meta Ads | 광고선전비 / SNS광고 | 가능 |
| 공유오피스 | 지급임차료 / 공유오피스 | 가능 |
| 외주 개발비 | 외주용역비 / 개발외주 | 가능 |
| 기보 정책자금 이자 | 이자비용 / 정책자금 이자 | 가능 |
| 은행 대출 이자 | 이자비용 / 은행대출 이자 | 가능 |
| 보증료 납부 | 지급수수료 / 보증수수료 | 가능 |

---

# 5. 예상된 범위밖 이벤트 정의

예상된 범위밖 이벤트란 다음을 의미한다.

```text
스타트텍스가 거래 유형을 알고 있지만,
셀프결산 엔진에서 최종 세무처리까지 자동 처리하지 않는 거래
```

이 경우:

```text
회계처리 가능
자료누적 가능
정기신고 준비 가능
세무사 전달 가능
셀프결산 불가
```

상태로 처리한다.

---

# 6. 예상된 범위밖 이벤트 처리 표

아래 표는 Cursor가 구현할 때 그대로 참조해야 하는 기본 룰이다.

| 이벤트 유형 | 감지 키워드/조건 | 차변 계정 | 대변 계정 | 임시계정명 | out_of_scope_event_type | closing_status | 사용자 안내문 | 전문가 자료 포함 |
|---|---|---|---|---|---|---|---|---|
| 투자유치 | 투자금, 유상증자, 투자자 입금, 주금납입 | 보통예금 | 임시자본거래 / 투자유치금 | 임시자본거래-투자유치금 | INVESTMENT | NEED_EXPERT_REVIEW | 투자유치 거래가 감지되었습니다. 회계자료는 저장되지만 결산은 전문가 검토가 필요합니다. | O |
| SAFE | SAFE, 조건부지분인수, 세이프계약 | 보통예금 | 임시전환증권 / SAFE | 임시전환증권-SAFE | SAFE | NEED_EXPERT_REVIEW | SAFE 계약 관련 거래가 감지되었습니다. 결산은 전문가 검토가 필요합니다. | O |
| RCPS | 상환전환우선주, RCPS, 우선주 투자 | 보통예금 | 임시우선주 / RCPS | 임시우선주-RCPS | RCPS | NEED_EXPERT_REVIEW | RCPS 거래가 감지되었습니다. 결산은 전문가 검토가 필요합니다. | O |
| 전환사채 | 전환사채, CB, convertible bond | 보통예금 | 임시전환사채 | 임시전환사채 | CONVERTIBLE_BOND | NEED_EXPERT_REVIEW | 전환사채 거래가 감지되었습니다. 결산은 전문가 검토가 필요합니다. | O |
| 신주인수권/전환권 | BW, 신주인수권, 전환권 | 보통예금 | 임시전환권거래 | 임시전환권거래 | EQUITY_DERIVATIVE | NEED_EXPERT_REVIEW | 전환권/신주인수권 관련 거래가 감지되었습니다. 전문가 검토가 필요합니다. | O |
| 외화거래 | 외화, USD, EUR, 환전, 해외송금 | 외화예금 또는 보통예금 | 임시해외거래 | 임시해외거래 | FOREIGN_TRANSACTION | NEED_EXPERT_REVIEW | 외화거래가 감지되었습니다. 자료는 저장되지만 결산은 전문가 검토가 필요합니다. | O |
| 해외매출 | 해외고객, 해외매출, PayPal 입금, Stripe 해외 | 보통예금 또는 외상매출금 | 임시해외매출 | 임시해외매출 | FOREIGN_SALES | NEED_EXPERT_REVIEW | 해외매출 가능성이 있는 거래가 감지되었습니다. 결산은 전문가 검토가 필요합니다. | O |
| 복잡 재고 | 재고, 상품매입 대량, 창고, 물류재고 | 임시재고자산 | 보통예금 또는 외상매입금 | 임시재고자산 | COMPLEX_INVENTORY | NEED_EXPERT_REVIEW | 재고 관련 복잡 거래가 감지되었습니다. 결산은 전문가 검토가 필요합니다. | O |
| 제조원가 | 원재료, 생산, 제조, 공장, 가공비 | 임시제조원가 | 보통예금 또는 미지급금 | 임시제조원가 | MANUFACTURING_COST | NEED_EXPERT_REVIEW | 제조원가 관련 거래가 감지되었습니다. 결산은 전문가 검토가 필요합니다. | O |
| 공사/프로젝트원가 | 공사원가, 시공, 설치공사 | 임시공사원가 | 보통예금 또는 미지급금 | 임시공사원가 | PROJECT_COST | NEED_EXPERT_REVIEW | 공사/프로젝트 원가 거래가 감지되었습니다. 전문가 검토가 필요합니다. | O |
| 특수관계자 거래 | 대표자 가족, 관계회사, 계열사, 특수관계 | 임시특수관계자거래 | 거래 방향별 상대계정 | 임시특수관계자거래 | RELATED_PARTY | NEED_EXPERT_REVIEW | 특수관계자 가능 거래가 감지되었습니다. 결산은 전문가 검토가 필요합니다. | O |
| 가지급금 | 대표자 출금, 대표 개인사용, 개인계좌 송금 | 가지급금 | 보통예금 | 가지급금 | ADVANCE_TO_REPRESENTATIVE | NEED_EXPERT_REVIEW | 가지급금 가능 거래가 감지되었습니다. 전문가 검토가 필요합니다. | O |
| 법인 금융투자 | 주식매수, ETF, 코인, 펀드, 증권사 | 임시금융투자자산 | 보통예금 | 임시금융투자자산 | FINANCIAL_INVESTMENT | NEED_EXPERT_REVIEW | 법인 금융투자 거래가 감지되었습니다. 결산은 전문가 검토가 필요합니다. | O |
| 복잡 차량 | 차량리스, 렌트, 법인차, 차량구입, 고액차량비 | 임시차량관련계정 | 보통예금 또는 카드미지급금 | 임시차량관련계정 | VEHICLE_COMPLEX | NEED_EXPERT_REVIEW | 차량 관련 복잡 거래가 감지되었습니다. 결산은 전문가 검토가 필요할 수 있습니다. | O |
| 복잡 세액공제/감면 | 연구개발비 세액공제, 고용증대, 투자세액공제 | 관련 비용 또는 임시세액공제검토 | 관련 상대계정 | 임시세액공제검토 | TAX_CREDIT_COMPLEX | NEED_EXPERT_REVIEW | 복잡 세액공제/감면 가능성이 있습니다. 전문가 검토가 필요합니다. | O |
| 임원퇴직/주식보상 | 임원퇴직금, 스톡옵션, 주식보상 | 임시보상비용 | 미지급금 또는 보통예금 | 임시보상비용 | EQUITY_COMPENSATION_OR_EXECUTIVE_RETIREMENT | NEED_EXPERT_REVIEW | 임원퇴직/주식보상 관련 거래가 감지되었습니다. 전문가 검토가 필요합니다. | O |

---

# 7. 예상된 범위밖 이벤트 전표 생성 원칙

예상된 범위밖 이벤트도 반드시 JournalEntry / JournalEntryLine으로 저장한다.

단, 최종 계정 확정이 아니라 전문가 검토 전 임시 회계처리다.

예시: 투자유치

```text
차변: 보통예금
대변: 임시자본거래 / 투자유치금
out_of_scope_event_type = INVESTMENT
closing_status = NEED_EXPERT_REVIEW
```

예시: SAFE

```text
차변: 보통예금
대변: 임시전환증권 / SAFE
out_of_scope_event_type = SAFE
closing_status = NEED_EXPERT_REVIEW
```

예시: 가지급금

```text
차변: 가지급금
대변: 보통예금
out_of_scope_event_type = ADVANCE_TO_REPRESENTATIVE
closing_status = NEED_EXPERT_REVIEW
```

---

# 8. 미예상 범위밖 거래 정의

미예상 범위밖 거래란 다음 어디에도 매칭되지 않는 거래다.

- 11번 계정 체계
- 12번 자동분류 룰
- 13번 질문 엔진
- 14번 세무속성 룰
- 15번 결산 범위 룰
- 16번 예상 범위밖 이벤트 표

즉, 앱이 사전에 예상하지 못한 거래다.

---

# 9. 미예상 범위밖 최종 방어계정

미예상 범위밖 거래는 반드시 아래 계정으로 처리한다.

| 항목 | 값 |
|---|---|
| account_title | 기타확인필요 |
| sub_account_title | 미분류범위밖거래 |
| out_of_scope_event_type | UNKNOWN_OUT_OF_SCOPE |
| closing_status | NEED_EXPERT_REVIEW |
| fallback_applied | true |

---

# 10. 미예상 범위밖 전표 생성 규칙

카드 사용:

```text
차변: 기타확인필요 / 미분류범위밖거래
대변: 카드미지급금
```

계좌 출금:

```text
차변: 기타확인필요 / 미분류범위밖거래
대변: 보통예금
```

계좌 입금:

```text
차변: 보통예금
대변: 기타확인필요 / 미분류범위밖거래
```

미지급 거래:

```text
차변: 기타확인필요 / 미분류범위밖거래
대변: 미지급금
```

---

# 11. Fallback Chain 우선순위

미매칭 거래는 바로 기타확인필요로 가지 않는다.

반드시 아래 순서를 따른다.

```text
1. 명시 화이트리스트
2. 명시 블랙리스트
3. 업종/카테고리 추론
4. 금액/시간/증빙 기반 추론
5. 기존 계정 중 가장 가까운 계정 매핑
6. 예상된 범위밖 이벤트 매핑
7. 미예상 범위밖 최종 방어계정
```

---

# 12. 잡비와 기타확인필요의 차이

## 12-1. 잡비

잡비는 범위 안 거래 중 정말 소액이고 의미가 크지 않은 기타 비용이다.

예:
- 종량제봉투
- 소액 생활잡화
- 기타 소액 운영비

잡비는 결산 가능 범위 안에 있을 수 있다.

---

## 12-2. 기타확인필요

기타확인필요는 범위밖 또는 미예상 거래의 최종 방어계정이다.

```text
잡비 ≠ 기타확인필요
```

---

# 13. Fallback 분류와 Out-of-Scope 이벤트 분리

## 13-1. Fallback 분류

Fallback 분류는 룰 매칭이 약할 때 가장 가까운 계정을 찾는 과정이다.

Fallback 분류 자체는 결산불가 사유가 아니다.

---

## 13-2. Out-of-Scope 이벤트

Out-of-Scope 이벤트는 셀프결산 범위를 벗어나는 거래다.

이 경우:
- 회계처리 가능
- 자료누적 가능
- 정기신고 가능
- 셀프결산 불가

로 처리한다.

---

# 14. out_of_scope_event 저장 구조

OutOfScopeEvent 모델에는 최소한 다음 필드가 필요하다.

| 필드 | 설명 |
|---|---|
| id | 이벤트 ID |
| corporationId | 법인 ID |
| transactionId | 연결 거래 ID |
| eventType | out_of_scope_event_type |
| detectedAt | 감지 시각 |
| detectedRule | 감지 룰 ID |
| description | 설명 |
| temporaryAccountTitle | 임시 대계정 |
| temporarySubAccountTitle | 임시 보조계정 |
| closingStatusAfter | 감지 후 결산 상태 |
| userMessageShown | 사용자 안내 여부 |
| resolvedAt | 해결 시각 |
| resolvedByUserId | 해결한 사용자/관리자 |

---

# 15. TransactionRaw 저장 필드

TransactionRaw에는 다음 필드가 필요하다.

```text
out_of_scope_event
out_of_scope_event_type
fallback_applied
fallback_tier
temporary_account_title
temporary_sub_account_title
```

---

# 16. ClassificationAudit 저장 필드

ClassificationAudit에는 다음 필드를 저장한다.

```text
matched_rule_id
matched_keywords
fallback_tier
fallback_steps
out_of_scope_detected
out_of_scope_event_type
temporary_account_title
temporary_sub_account_title
requires_expert_review
applied_rule_version
```

---

# 17. Closing Gate 연동

범위밖 이벤트 감지 시:

```text
out_of_scope_event = true
closing_status = NEED_EXPERT_REVIEW
```

NEED_EXPERT_REVIEW 상태여도 다음은 계속 허용한다.

- 거래 업로드
- 거래 자동분류
- 거래 검토
- 분류 확정
- 회계 확정
- 원천세 준비
- 부가세 준비
- 지급명세서 준비
- 세무사용 자료 내보내기

차단되는 것은 다음뿐이다.

```text
셀프결산 시작
법인세 신고값 자동 산출
```

---

# 18. 사용자 안내 문구

예상된 범위밖 이벤트 안내:

```text
이 거래는 스타트텍스 셀프결산 범위를 벗어날 수 있습니다.
회계처리와 자료정리는 계속 진행되며,
연말 결산 시 전문가 검토가 필요합니다.
```

미예상 범위밖 이벤트 안내:

```text
이 거래는 일반 자동분류 규칙에 포함되지 않아 임시 계정으로 안전하게 저장했습니다.
자료는 계속 누적되며, 결산 시 전문가 검토 항목으로 표시됩니다.
```

---

# 19. 세무사용 자료 패키지 포함 규칙

범위밖 이벤트가 있으면 Export에 반드시 포함한다.

포함 항목:

- 범위밖 이벤트 목록
- 원 거래 정보
- 적용된 임시계정
- out_of_scope_event_type
- 감지 룰
- 사용자 질문/답변
- 전표
- ClassificationAudit
- ClosingAudit
- fallback 적용 내역

---

# 20. 관리자 보정 가능 구조

관리자는 다음을 수정할 수 있어야 한다.

- 임시계정 → 최종계정
- out_of_scope_event_type
- closing_status
- fallback_applied
- temporary_account_title
- temporary_sub_account_title

모든 수정은 Audit에 남긴다.

---

# 21. 구현 원칙

## 21-1. 프론트 판단 금지

프론트는 범위밖 여부를 판단하지 않는다.

프론트는 서버가 내려준 다음 값만 표시한다.

```text
out_of_scope_event
out_of_scope_event_type
closing_status
userMessage
```

---

## 21-2. Parser 판단 금지

Parser는 범위밖 여부를 판단하지 않는다.

Parser는 원자료를 저장하고 TransactionRaw를 생성할 뿐이다.

범위밖 판단은 Rule Engine / OutOfScopeDetector가 담당한다.

---

## 21-3. Journal 생성 원칙

JournalEntry 생성 시:

- 범위 안 거래는 정상 계정
- 예상 범위밖 거래는 이벤트별 임시계정
- 미예상 범위밖 거래는 기타확인필요 / 미분류범위밖거래

를 사용한다.

---

# 22. 최종 핵심 원칙

| 원칙 |
|---|
| 스타트텍스는 거래를 버리지 않는다 |
| 모든 거래는 상태를 가진다 |
| 모든 거래는 계정을 가진다 |
| 모든 거래는 복식부기로 저장된다 |
| 범위밖 거래도 회계처리한다 |
| 범위밖 거래도 자료누적한다 |
| 범위밖 거래도 정기신고 준비는 계속한다 |
| 셀프결산만 차단한다 |
| 예상된 범위밖 거래는 이벤트별 임시계정으로 처리한다 |
| 미예상 범위밖 거래는 기타확인필요 / 미분류범위밖거래로 처리한다 |
| 잡비와 기타확인필요는 다르다 |
| Fallback 분류와 Out-of-Scope 이벤트는 다르다 |
| 모든 범위밖 이벤트는 세무사용 자료 패키지에 포함된다 |
