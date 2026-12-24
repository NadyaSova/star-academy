-- Схема базы. Уже применена к проекту Supabase (миграции initial_schema, sets_per_user, sets_user_id_not_null,
-- add_hebrew_words_function, add_hebrew_words_translation, lessons_and_lesson_runs).
-- Файл хранится для истории и на случай, если проект придётся создать заново.

-- Наборы заданий и сами задания. Пользователь видит только свои наборы (sets.user_id),
-- менять их может только администратор (через панель Supabase или MCP).
create table public.sets (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users on delete cascade,
  type       text not null,              -- 'hebrew-spelling'
  title      text not null,
  created_at timestamptz not null default now()
);
create index sets_user_id on public.sets (user_id);

create table public.items (
  id         bigint generated always as identity primary key,
  set_id     bigint not null references public.sets on delete cascade,
  data       jsonb not null,             -- для hebrew-spelling: { "word": "[ת]מיד", "sentence": "אני {word} ...", "translation": "Я всегда ..." }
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

create policy "sets: own rows" on public.sets
  for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "items: rows of own sets" on public.items
  for select to authenticated
  using (exists (
    select 1 from public.sets s
    where s.id = items.set_id and s.user_id = (select auth.uid())
  ));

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

-- ---------- Добавление слов администратором (скилл hebrew-spelling-words) ----------
-- Миграции add_hebrew_words_function и add_hebrew_words_translation. Таблица и функции недоступны из приложения:
-- ими пользуется только администратор через Supabase MCP или коннектор.

-- Короткие имена учеников, чтобы не хранить email в скилле. Заполняется вручную.
create table public.learners (
  alias        text primary key,
  user_id      uuid not null unique references auth.users on delete cascade,
  display_name text not null
);
alter table public.learners enable row level security;
revoke all on public.learners from anon, authenticated;

-- Слово без разметки: "[ת]מי[ד/ת]" -> "תמיד", "ש[ו/]מר" -> "שומר", "[-/ו]" -> "".
-- Должно совпадать с parseWord() из js/hebrew.js: по нему строится item_id прогресса.
create function public.hebrew_plain(pattern text) returns text
language sql immutable set search_path = ''
as $$ select replace(regexp_replace(pattern, '\[([^]/]*)(/[^]]*)?\]', '\1', 'g'), '-', '') $$;

-- Создаёт набор hebrew-spelling для ученика. Сначала проверяет все слова; при ошибке ничего не пишет.
-- Если слово ученик уже тренировал, возвращает его в коробку 1 с повторением сегодня.
create function public.add_hebrew_words(learner text, set_title text, words jsonb)
returns table (out_word text, out_plain text, out_status text)
language plpgsql security definer set search_path = ''
as $$
declare
  v_owner uuid;
  v_set   bigint;
  v_w     jsonb;
  v_pat   text;
  v_plain text;
  v_bad   text;
  v_today date := (now() at time zone 'Asia/Jerusalem')::date;
begin
  select l.user_id into v_owner from public.learners l where l.alias = learner;
  if v_owner is null then
    raise exception 'Нет ученика «%». Есть: %', learner, (select string_agg(alias, ', ') from public.learners);
  end if;
  if jsonb_typeof(words) is distinct from 'array' or jsonb_array_length(words) = 0 then
    raise exception 'words должен быть непустым JSON-массивом';
  end if;

  for v_w in select value from jsonb_array_elements(words) loop
    v_pat := v_w->>'word';
    if v_pat is null or position('[' in v_pat) = 0 then
      raise exception 'В слове «%» не отмечено ни одной буквы в [скобках]', v_pat;
    end if;
    v_plain := public.hebrew_plain(v_pat);
    if position('[' in v_plain) > 0 or position(']' in v_plain) > 0 then
      raise exception 'Неверные скобки в слове «%»', v_pat;
    end if;
    select string_agg(x.m[1], ', ') into v_bad
      from regexp_matches(v_pat, '\[([^]/]*)\]', 'g') as x(m)
      where char_length(x.m[1]) <> 1 or position(x.m[1] in 'תטכקחאעהסשבוך') = 0;
    if v_bad is not null then
      raise exception 'В слове «%» у [%] нет пары для автоматических вариантов: укажите варианты явно, например [ד/ת]', v_pat, v_bad;
    end if;
    if v_plain ~ '[כמנפצ]$' then
      raise exception 'В слове «%» в конце должна стоять конечная форма буквы (ך ם ן ף ץ)', v_pat;
    end if;
    if v_plain ~ '[ךםןףץ].' then
      raise exception 'В слове «%» конечная форма буквы стоит не в конце', v_pat;
    end if;
    if position('{word}' in coalesce(v_w->>'sentence', '')) = 0 then
      raise exception 'В предложении для «%» нет {word}', v_pat;
    end if;
    if coalesce(v_w->>'translation', '') !~ '[а-яА-ЯёЁ]' then
      raise exception 'Для «%» нет перевода предложения на русский: добавьте поле translation', v_pat;
    end if;
  end loop;

  insert into public.sets (user_id, type, title)
    values (v_owner, 'hebrew-spelling', set_title)
    returning id into v_set;

  for v_w in select value from jsonb_array_elements(words) loop
    v_pat := v_w->>'word';
    v_plain := public.hebrew_plain(v_pat);
    insert into public.items (set_id, data)
      values (v_set, jsonb_build_object(
        'word', v_pat, 'sentence', v_w->>'sentence', 'translation', trim(v_w->>'translation')));
    update public.progress set box = 1, due_date = v_today
      where user_id = v_owner and item_id = 'he:' || v_plain;
    out_word := v_pat;
    out_plain := v_plain;
    out_status := case when found then 'уже было — вернулось в повторение' else 'новое' end;
    return next;
  end loop;
end $$;

revoke execute on function public.hebrew_plain(text) from public, anon, authenticated;
revoke execute on function public.add_hebrew_words(text, text, jsonb) from public, anon, authenticated;

-- ---------- Занятия-страницы (английский) ----------
-- Миграция lessons_and_lesson_runs. Ученик видит только свои занятия, добавляет их администратор.
create table public.lessons (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users on delete cascade,
  subject    text not null check (subject in ('english')),
  title      text not null,
  topic      text,
  html       text not null,
  created_at timestamptz not null default now()
);
create index lessons_user_created on public.lessons (user_id, created_at desc);

-- Каждое прохождение занятия до конца. details: [{ "task": 1, "count": 1, "wrote": "goed", "right": "went" }]
create table public.lesson_runs (
  id         bigint generated always as identity primary key,
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  lesson_id  bigint not null references public.lessons on delete cascade,
  total      int not null check (total >= 0),
  correct    int not null check (correct between 0 and total),
  mistakes   int not null check (mistakes >= 0),
  details    jsonb not null default '[]',
  started_at timestamptz,
  created_at timestamptz not null default now()
);
create index lesson_runs_user_created on public.lesson_runs (user_id, created_at desc);
create index lesson_runs_lesson_id on public.lesson_runs (lesson_id);

alter table public.lessons     enable row level security;
alter table public.lesson_runs enable row level security;

create policy "lessons: own rows" on public.lessons
  for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "lesson_runs: read own rows" on public.lesson_runs
  for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "lesson_runs: add to own lessons" on public.lesson_runs
  for insert to authenticated
  with check ((select auth.uid()) = user_id and exists (
    select 1 from public.lessons l
    where l.id = lesson_id and l.user_id = (select auth.uid())
  ));

revoke all on public.lessons, public.lesson_runs from anon, authenticated;
grant select on public.lessons to authenticated;
grant select, insert on public.lesson_runs to authenticated;

-- Добавляет занятие ученику. Доступна только администратору (Supabase MCP или коннектор).
create function public.add_lesson(learner text, subject text, title text, topic text, html text)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  v_owner uuid;
  v_id    bigint;
begin
  select l.user_id into v_owner from public.learners l where l.alias = learner;
  if v_owner is null then
    raise exception 'Нет ученика «%». Есть: %', learner, (select string_agg(alias, ', ') from public.learners);
  end if;
  if coalesce(trim(title), '') = '' then
    raise exception 'У занятия нет названия';
  end if;
  if position('lesson/lesson.js' in coalesce(html, '')) = 0 or position('Lesson.start' in html) = 0 then
    raise exception 'Страница занятия должна подключать lesson/lesson.js и вызывать Lesson.start';
  end if;
  insert into public.lessons (user_id, subject, title, topic, html)
    values (v_owner, add_lesson.subject, trim(add_lesson.title), nullif(trim(add_lesson.topic), ''), add_lesson.html)
    returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.add_lesson(text, text, text, text, text) from public, anon, authenticated;
