-- AI 상담 챗봇 대화 기록 + 사용량 제한용
create table if not exists public.chat_logs (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  ip_hash text not null,
  question text not null,
  answer text,
  model text
);
create index if not exists chat_logs_ip_time on public.chat_logs (ip_hash, created_at desc);
create index if not exists chat_logs_time on public.chat_logs (created_at desc);
alter table public.chat_logs enable row level security;
revoke all on table public.chat_logs from anon, authenticated;
grant select, insert, delete on table public.chat_logs to service_role;

-- 오래된 대화 기록은 90일 뒤 자동 삭제
select cron.unschedule('chat-logs-cleanup') where exists (select 1 from cron.job where jobname = 'chat-logs-cleanup');
select cron.schedule('chat-logs-cleanup', '30 18 * * *', $$ delete from public.chat_logs where created_at < now() - interval '90 days' $$);
