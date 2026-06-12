# StartTex Mobile (거래 검토 MVP)

Expo SDK **54** + Supabase Auth + Nest API (`backend/`).  
폰 **Expo Go 54.x** 와 버전을 맞춰 두었습니다.

## 설정

1. `cp .env.example .env` 후 값 확인
2. `EXPO_PUBLIC_API_URL`: 실기기/에뮬레이터에서는 PC LAN IP 사용 (예: `http://192.168.0.10:3000/api/v1`)
   - Android 에뮬레이터: `http://10.0.2.2:3000/api/v1`
3. `backend`에서 `npm run start:dev` 실행

## 실행

```bash
cd apps/mobile
npm install
npm start
```

## 흐름

로그인 → bootstrap → 회사 선택/생성 → 업로드 → Job polling → 검토 리스트 → 상세 → 분류 확정 → 회계 확정

프론트는 백엔드 상태·API 응답만 표시하며, 세무/회계 판단은 하지 않습니다.
