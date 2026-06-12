# Phase A 완료 정리 (2026-05)

> 목적: 회계확정 · VAT 전표 · 자동분류 · 검토 UX 기준을 코드·문서 SSoT로 고정.

---

## 1. 완료 체크리스트

### 구현 완료

| 영역 | 내용 |
|------|------|
| 전표 엔진 | `JournalEntryService` — DEDUCTIBLE 3줄 / 그 외 2줄, 차대합 검증, `sub_account_title` 라인 저장 |
| VAT 역산 | `ROUND(합계/1.1)`, CSV `vatAmount` 우선, 불일치 시 거부 |
| 회계 확정 | `confirmTransaction` 단일 진입점, 멱등, 실패 시 `NEED_REVIEW` 롤백 + DRAFT 전표 삭제 |
| 자동 확정 | 질문 없음 → `autoClassify` 후 `confirmTransaction` 연쇄 (업로드 경로 포함) |
| 검토 API | `CONFIRM_ACCOUNTING` 원샷 (분류확정+회계확정), 메모 upsert, `REVIEW_MEMO_REQUIRED` |
| 검토 목록 | `NEED_REVIEW` + `USER_CONFIRMED` + `ACCOUNTING_CONFIRMED`, 확인필요 우선 정렬 |
| 표시 | `accountLine` = `대분류-소분류` (예: 복리후생-식대), 카드에 `/ 공제` |
| 모바일 | 회계 처리 확정 1버튼, 메모 debounce 자동저장, KeyboardAvoidingView |

### 주요 변경 파일 (Backend)

- `accounting/journal-entry.service.ts`, `journal/journal-entry.builder.ts`, `vat/vat-split.util.ts`
- `accounting/chart-of-accounts/settlement-display.util.ts`
- `transactions/transactions.service.ts`, `transactions-review.service.ts`
- `transactions/review/review-badge.util.ts`, `review-memo.policy.ts`, `review-confirm.policy.ts`, `review-list-sort.util.ts`
- `uploads/jobs/upload-auto-classify.service.ts`
- `common/state-machine/transitions/transaction.transitions.ts`
- `common/errors/error-codes.ts` (`JOURNAL_VALIDATION_FAILED`, `REVIEW_MEMO_REQUIRED`)

### 주요 변경 파일 (Mobile)

- `app/(app)/transactions/index.tsx`, `[id].tsx`
- `components/ReviewBadge.tsx`, `lib/classificationDisplay.ts`, `api/types.ts`

### Migration (Phase A 관련)

| Migration | 내용 |
|-----------|------|
| `20260523141607_phase_a_sub_account` | `transaction_raw.sub_account_title` 등 |
| `20260524142242_add_journal_line_sub_account` | `journal_entry_lines.sub_account_title` |

### 통과 테스트 (로컬/CI 기준)

| Suite | 비고 |
|-------|------|
| `journal-entry.builder.spec.ts` | VAT 3줄/2줄, 검증 코드 |
| `settlement-display.util.spec.ts` | 대-소 표시 |
| `review-memo.policy.spec.ts` | 메모 필수 정책 |
| `review-list-sort.spec.ts` | 목록 정렬 |
| `transaction.transitions.spec.ts` | `ACCOUNTING_PROCESSING` → `NEED_REVIEW` |
| `classification.pipeline.spec.ts` | auto → `ACCOUNTING_CONFIRMED`, 3줄 전표 |
| `upload-parser.pipeline.spec.ts` | 업로드 후 자동 전표 |
| `transactions-review.pipeline.spec.ts` | 원샷 확정, 메모 필수, 목록 정렬 |
| `classification-rule-engine.spec.ts` | T1~T13 |

> `duplicate candidate visible in review list` — 기존 flaky, Phase A 범위 외.

### 실기기 확인 (사용자 보고)

- 확인필요: 질문+메모 → 회계 처리 확정 → 목록에서 처리완료 구역으로 이동 ✅
- 자동 처리 건: 목록 하단 처리완료 표시 ✅
- 업로드 10건 중 확인필요 4건 표시 (나머지 자동 회계확정) ✅

### 보류 (Phase A 밖 · 나중)

| 항목 | 비고 |
|------|------|
| 상세 「분류」 섹션 | 카드/한 줄 표시로 충분, 별도 섹션 불필요 (합의) |
| 처리완료 상세 **전표(차·대) 표** | 완성 UX, Phase B 이후 또는 B 내 선행 |
| `docs/07_api_contract.md` | `PATCH .../review` `CONFIRM_ACCOUNTING` 반영 필요 |
| `docs/12` §5-2 | 문서상 무질문 시 수동 분류확정 — **제품은 자동 회계확정** (합의 이탈, 문서 갱신 예정) |
| TAX_INVOICE / 미지급금 / 외주 전표 | Phase C~ |
| Reconciliation / 카드대금 출금 | 17번 §4-3, Phase C |
| VAT 3줄 외 EXEMPT 세부 정책 문서화 | 14번 보강 |

---

## 2. 문서 정합성 (11~17)

| 검증 항목 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 코드 |
|-----------|----|----|----|----|----|----|-----|------|
| confirm 시 전표 생성 | ○ | ○ | — | — | ○ | — | **○** | **○** |
| DEDUCTIBLE 3줄 | ○ | — | — | ○ | — | — | **○** | **○** |
| NON_DEDUCTIBLE 등 2줄 | — | — | — | ○ | — | — | **○** | **○** |
| sub_account_title 저장 | **○** | ○ | ○ | — | — | ○ | **○** | **○** |
| 질문 없음 자동 회계확정 | — | △ | ○ | — | ○ | — | ○ | **○** |
| 확인필요 원샷 회계처리 | — | — | ○ | — | — | — | — | **○** (07 미기재) |
| 메모 필수 (확인필요) | — | — | △ | — | — | — | — | **○** (13은 질문 철학, 메모는 제품 합의) |
| NEED_REVIEW 롤백 | — | ○ | — | — | — | — | — | **○** |

**○** 일치 · **△** 문서 갱신 권장 · **—** 해당 없음

### 제품 합의로 문서보다 앞선 구현

1. **무질문 거래**: 12번 §5-2는 사용자 「분류확정」 전제 → 구현은 **자동 `ACCOUNTING_CONFIRMED`** (17번·세무사 UX와 일치, 12번 §5-2 수정 예정).
2. **메모 필수**: 13번에 명시적 5자 규칙 없음 → `review-memo.policy.ts`에 코드 SSoT.

### 충돌 없음 (핵심 회계)

- 17번 §4-2 카드 발생전표, §7~8 VAT, §7 복식부기 — **구현 일치**.
- 11번 계정·보조계정 — `sub_account_title` 전표 라인 반영.
- 16번 OOS — defense fallback은 질문 유지, 자동 확정 대상 아님.

---

## 3. Phase B 착수 전 설계 (요약)

> 상세: 본 문서 §4 또는 별도 설계 회의. **코드 착수 전 설계 보고 완료 후 구현.**

(설계 본문은 사용자 전달용 응답에 포함)

---

## 4. Phase B 원칙 (고정)

- **목표**: 「이번 달 장부가 마감 가능한 상태인지」 판단 기반.
- **하지 않음**: 법인세 계산, 결산 엔진 전체, 카드 대금 출금, OOS DB, 신고 연동.

---

*Status: Phase A 실질 완료 · Phase B 설계 대기*
