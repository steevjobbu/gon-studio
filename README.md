# iam_thegon ㅣ 더 곤

THE GON STUDIO 브랜드 페이지. 집을 고치며 삶을 기록하는 잡부, 더 곤.

사이트: https://iamthegon.vercel.app (thegonstudio.vercel.app, illo-must.vercel.app, illomust.vercel.app, surigon.vercel.app 은 이 주소로 자동 연결)

- 정적 페이지: `index.html` (빌드 과정 없음)
- 배포: Vercel (GitHub `main` 브랜치에 올리면 자동 배포)
- 문의 폼: Supabase `inquiries` 테이블에 저장 (`supabase.sql`)
- 새 문의 알림: Supabase Edge Function `notify-inquiry` (`supabase/functions/notify-inquiry/index.ts`)
  - 이메일: Resend로 발송
  - 카카오톡: '나에게 보내기'로 발송, 토큰은 매일 자동 갱신 (`supabase/notify.sql`)

## 문의 확인하는 법
Supabase 대시보드 > gon-brand 프로젝트 > Table Editor > `inquiries`

## 내용 수정하는 법
GitHub에서 `index.html`을 열고 연필(Edit) 버튼으로 수정 후 Commit 하면 1분 안에 사이트에 반영됩니다.

## 블로그 연결
`config.js`의 `BLOG_URL`에 주소를 넣으면 채널 섹션과 하단에 자동으로 표시됩니다.
