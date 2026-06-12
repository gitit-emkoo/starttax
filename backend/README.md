# StartTax API (Phase 1)

NestJS + Prisma + Supabase PostgreSQL

## 로컬 실행

```bash
cd backend
cp ../.env.example .env
# DATABASE_URL, DIRECT_URL 설정 후
npm install
npx prisma migrate deploy
npm run start:dev
```

## Phase 1 API

| Method | Path | 설명 |
|--------|------|------|
| POST | `/api/v1/users/bootstrap` | Supabase 로그인 후 앱 User 최초 등록 (멱등) |
| POST | `/api/v1/transactions/upload` | 거래자료 multipart 업로드 → **202** + ParserJob |
| GET | `/api/v1/uploads/jobs/:jobId` | ParserJob 상태 polling |
| GET | `/api/v1/uploads/:uploadId/duplicate-candidate` | 중복 업로드 비교 정보 |
| POST | `/api/v1/uploads/:uploadId/resolve-duplicate` | 중복 해결 (`KEEP_EXISTING` / `REPLACE_WITH_NEW` / `KEEP_BOTH`) |
| POST | `/api/v1/uploads/jobs/:jobId/retry` | FAILED ParserJob 재시도 |
| POST | `/api/v1/companies` | 법인 생성 |
| GET | `/api/v1/companies/me` | 내 법인 |
| POST | `/api/v1/employees` | 직원 생성 |
| GET | `/api/v1/transactions` | 거래 목록 |
| GET | `/api/v1/transactions/:id` | 거래 상세 |
| POST | `/api/v1/transactions/:id/confirm` | 회계 확정 (상태머신+전표) |
| GET | `/api/v1/transactions/review` | 거래 검토 리스트 (pagination) |
| GET | `/api/v1/transactions/:id/detail` | 거래 검토 상세 (audit·질문·업로드) |
| PATCH | `/api/v1/transactions/:id/review` | 검토 수정·메모·첨부·confirm-classification |

### 인증 헤더 (Phase 1.1b)

- `Authorization: Bearer <Supabase access_token>` — JWT 검증 후 `users.auth_user_id`와 매칭
- `X-Corporation-Id`: 법인 스코프 API에 필수 (멤버십 서버 검증)

`.env`에 `SUPABASE_URL` 필수. JWT는 Supabase **JWKS**(ECC P-256)로 검증합니다.

**완전 설정(권장)** — `.env`에 아래도 추가:

```env
SUPABASE_JWT_SECRET=레거시_HS256_시크릿
```

복사 위치: Dashboard → **Project Settings → JWT Keys** → **PREVIOUS KEY (Legacy HS256)** 옆 Reveal/Copy.  
신규 로그인(ECC)은 URL만으로 되고, 예전 HS256 토큰까지 허용하려면 이 값이 필요합니다.

### 로그인 후 호출 순서

1. Supabase Auth 로그인 → `access_token` 발급  
2. `POST /api/v1/users/bootstrap` + `Authorization: Bearer <token>` (최초 1회)  
3. 이후 `POST /api/v1/companies` 등 — 동일 Bearer + 필요 시 `X-Corporation-Id`

## 핵심 원칙

- 상태 전이: `StateMachineService.transition()` 단일 진입점
- 전표 생성: `JournalEntryService` 내부만
- confirm: Prisma `$transaction` + `ACCOUNTING_PROCESSING` + 실패 시 `USER_CONFIRMED` rollback
