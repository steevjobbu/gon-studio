-- 새 문의 알림 연결 (이메일 + 카카오톡)
-- __WEBHOOK_SECRET__ 자리에는 Edge Function 비밀값 WEBHOOK_SECRET과 같은 값을 넣어 실행합니다.

create extension if not exists pg_net;
create extension if not exists pg_cron;

-- 카카오 토큰 보관 (외부 접근 불가, Edge Function만 사용)
create table if not exists public.kakao_tokens (
  id int primary key default 1 check (id = 1),
  access_token text not null,
  refresh_token text not null,
  expires_at timestamptz not null,
  refresh_expires_at timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.kakao_tokens enable row level security;
revoke all on table public.kakao_tokens from anon, authenticated;

-- 문의가 들어오면 Edge Function 호출
create or replace function public.notify_new_inquiry()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  perform net.http_post(
    url := 'https://znprpfvzdgwyebiuzlug.supabase.co/functions/v1/notify-inquiry',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', '__WEBHOOK_SECRET__'),
    body := jsonb_build_object('record', to_jsonb(new))
  );
  return new;
end;
$$;

drop trigger if exists on_new_inquiry on public.inquiries;
create trigger on_new_inquiry
  after insert on public.inquiries
  for each row execute function public.notify_new_inquiry();

-- 카카오 토큰이 만료되지 않도록 매일 새벽 3시(한국시간) 갱신
select cron.unschedule('kakao-token-refresh') where exists (select 1 from cron.job where jobname = 'kakao-token-refresh');
select cron.schedule(
  'kakao-token-refresh',
  '0 18 * * *',
  $$ select net.http_post(
       url := 'https://znprpfvzdgwyebiuzlug.supabase.co/functions/v1/notify-inquiry/refresh',
       headers := jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', '__WEBHOOK_SECRET__'),
       body := '{}'::jsonb
     ) $$
);
