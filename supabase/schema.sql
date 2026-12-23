-- Выполнить один раз: Supabase → SQL Editor → New query → вставить весь файл → Run.

-- Состояние каждого слова: в какой «коробке» Лейтнера оно лежит и когда его повторять.
create table if not exists public.progress (
  user_id       uuid not null default auth.uid() references auth.users on delete cascade,
  item_id       text not null,
  box           int  not null default 1 check (box between 1 and 5),
  due_date      date not null default current_date,
  correct_count int  not null default 0,
  wrong_count   int  not null default 0,
  last_seen     timestamptz,
  primary key (user_id, item_id)
);

-- Журнал всех ответов: что Майя написала и как было правильно.
create table if not exists public.attempts (
  id         bigint generated always as identity primary key,
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  item_id    text not null,
  expected   text not null,
  answer     text not null,
  correct    boolean not null,
  created_at timestamptz not null default now()
);

create index if not exists attempts_user_created on public.attempts (user_id, created_at desc);

-- Каждый вошедший пользователь видит и меняет только свои строки.
alter table public.progress enable row level security;
alter table public.attempts enable row level security;

create policy "progress: own rows" on public.progress
  for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "attempts: own rows" on public.attempts
  for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

grant select, insert, update, delete on public.progress to authenticated;
grant select, insert on public.attempts to authenticated;
