-- 고니는 수리 중: 문의 저장 테이블
create table if not exists public.inquiries (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  name text not null check (char_length(name) between 1 and 40),
  phone text not null check (char_length(phone) between 1 and 30),
  area text check (area is null or char_length(area) <= 60),
  category text check (category is null or char_length(category) <= 30),
  message text not null check (char_length(message) between 1 and 2000),
  handled boolean not null default false
);

alter table public.inquiries enable row level security;

-- Data API 접근 권한: 방문자(anon)에게는 INSERT만 허용
revoke all on table public.inquiries from anon, authenticated;
grant insert (name, phone, area, category, message) on table public.inquiries to anon;

-- 방문자(anon)는 문의 '추가'만 가능. 조회/수정/삭제는 불가 (대시보드에서만 확인)
drop policy if exists "anyone can submit inquiry" on public.inquiries;
create policy "anyone can submit inquiry" on public.inquiries
  for insert to anon with check (handled = false);
