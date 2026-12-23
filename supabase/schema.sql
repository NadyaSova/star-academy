-- Схема базы. Уже применена к проекту maya-learning (миграция initial_schema).
-- Файл хранится для истории и на случай, если проект придётся создать заново.

-- Наборы заданий и сами задания. Читать может любой вошедший пользователь,
-- менять — только администратор (через панель Supabase или MCP).
create table public.sets (
  id         bigint generated always as identity primary key,
  type       text not null,              -- 'hebrew-spelling'
  title      text not null,
  created_at timestamptz not null default now()
);

create table public.items (
  id         bigint generated always as identity primary key,
  set_id     bigint not null references public.sets on delete cascade,
  data       jsonb not null,             -- для hebrew-spelling: { "word": "[ת]מיד", "sentence": "אני {word} ..." }
  created_at timestamptz not null default now()
);
create index items_set_id on public.items (set_id);

-- Состояние каждого слова: в какой «коробке» Лейтнера оно лежит и когда его повторять.
create table public.progress (
  user_id       uuid not null default auth.uid() references auth.users on delete cascade,
  item_id       text not null,
  box           int  not null default 1 check (box between 1 and 5),
  due_date      date not null default current_date,
  correct_count int  not null default 0,
  wrong_count   int  not null default 0,
  last_seen     timestamptz,
  primary key (user_id, item_id)
);

-- Журнал всех ответов: что написано и как было правильно.
create table public.attempts (
  id         bigint generated always as identity primary key,
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  item_id    text not null,
  expected   text not null,
  answer     text not null,
  correct    boolean not null,
  created_at timestamptz not null default now()
);
create index attempts_user_created on public.attempts (user_id, created_at desc);

alter table public.sets     enable row level security;
alter table public.items    enable row level security;
alter table public.progress enable row level security;
alter table public.attempts enable row level security;

create policy "sets: read when signed in" on public.sets
  for select to authenticated using (true);
create policy "items: read when signed in" on public.items
  for select to authenticated using (true);

-- Каждый пользователь видит и меняет только свой прогресс.
create policy "progress: own rows" on public.progress
  for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "attempts: own rows" on public.attempts
  for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

revoke all on public.sets, public.items, public.progress, public.attempts from anon;
grant select on public.sets, public.items to authenticated;
grant select, insert, update, delete on public.progress to authenticated;
grant select, insert on public.attempts to authenticated;
