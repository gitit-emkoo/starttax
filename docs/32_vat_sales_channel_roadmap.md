# 부가세 매출 채널 구현 로드맵 (docs/30 §7-3 실행 SSoT)

> **상태**: 2026-06-02 — Phase 2a 착수  
> **상위**: `docs/30` §7, `docs/01` §2-3, `docs/17` §4-7

---

## 0. 원칙 (꼬임 방지)

1. **법인카드 매입 `CARD_CSV`와 매출 ingest 분리** — uploadType·processingKind·UI 모두 별도.
2. **발생 ≠ 수금** — 카드/PG/스토어 **증빙 업로드 = 발생**, 통장 입금 = `ArSettlement` 수금만.
3. **신고 SSoT** — 국내 B2C 카드·현금 = **홈택스 (3)** 엑셀; 인앱 = **스토어 CSV** (Phase 2c).
4. **VAT bucket 확장 순** — (3) 먼저 → (4) ingest는 쇼핑몰형 후순위.
5. **기존 AR(세금계산서) 레일 변경 금지** — 복제·확장만.

---

## 1. 구현 순서

| 단계 | 명칭 | 산출 | 의존 |
|------|------|------|------|
| **2a** | 홈택스 카드매출 | `HOMETAX_CARD_SALES` → `CARD_SALES_OCCURRENCE` → bucket **(3)** | ✅ 착수 |
| **2b** | 현금영수증 매출 | `CASH_RECEIPT` + direction=SALES → (3) 합산 | 2a |
| **2c** | 인앱 스토어 | `STORE_SETTLEMENT` + Google/Apple 파서 | 2a |
| **2d** | (4) 결제대행 ingest | 입점몰형 — 타겟 외 후순위 | — |

---

## 2. Phase 2a — 홈택스 카드매출 (3)

### 2-1. 데이터 모델

```text
UploadType.HOMETAX_CARD_SALES
TransactionSourceType.HOMETAX_CARD_SALES
TransactionProcessingKind.CARD_SALES_OCCURRENCE
```

### 2-2. 파이프라인

```text
홈택스 카드·현금영수증 매출 엑셀 업로드
  → HometaxCardSalesParser
  → CardSalesOccurrenceIngest (서비스매출 + DEDUCTIBLE + CARD_SALES_OCCURRENCE)
  → CardSalesAccountingService (국세청 자료 → 자동 회계확정)
  → VAT prepare → bucket (3) + hometaxPayload code 3
```

### 2-3. 회계 전표 (발생)

```text
차변  매출채권
대변  서비스매출 + 부가세예수금
```

수금(PG 입금)은 **Phase 2a 범위 밖** — 기존 `ArSettlement` 확장은 2a-후속.

### 2-4. VAT

- `outputVatTotal = bucket(1).vat + bucket(3).vat + (4)수동`
- `FilingValidationSummary` — 업로드 합계 대조 (후속)

---

## 3. Phase 2c — 인앱 (설계만, 미구현)

```text
UploadType.STORE_SETTLEMENT
TransactionProcessingKind.STORE_SALES_OCCURRENCE
```

| provider | SSoT 파일 |
|----------|-----------|
| GOOGLE_PLAY | Earnings / Sales CSV |
| APPLE_APP_STORE | Financial Reports |

- Charge → 매출+예수금, Fee → PG수수료, Tax → VAT 성분
- 해외 → `docs/14` expert gate
- 홈택스 (3)와 **중복 탐지** (2c)

---

## 4. UI·문구

- **제거**: SSF·무신사 예시, 「홈택스 직접 확인」
- **추가**: 「홈택스 카드·현금영수증 매출 엑셀 업로드」월간/신고 시즌 안내

---

## 5. 완료 기준 (2a)

- [ ] `HOMETAX_CARD_SALES` 업로드 E2E
- [ ] bucket (3) 집계 + `hometaxPayload` code `3`
- [ ] `npm run test:vat` 픽스처 1건 이상
- [ ] 모바일 업로드 그룹 노출
