import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

// Сессия хранится в браузере и обновляется сама: войти нужно один раз.
export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

export async function getUser() {
  const { data } = await supabase.auth.getSession();
  return data.session?.user ?? null;
}

export async function signIn(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data.user;
}

export async function signOut() {
  await supabase.auth.signOut();
}

export async function loadProgress() {
  const { data, error } = await supabase.from('progress').select('*');
  if (error) throw error;
  return new Map(data.map((row) => [row.item_id, row]));
}

export async function saveResult(userId, itemId, state, { expected, answer, correct }) {
  const [p, a] = await Promise.all([
    supabase
      .from('progress')
      .upsert({ user_id: userId, item_id: itemId, ...state }, { onConflict: 'user_id,item_id' }),
    supabase
      .from('attempts')
      .insert({ user_id: userId, item_id: itemId, expected, answer, correct }),
  ]);
  if (p.error) throw p.error;
  if (a.error) throw a.error;
}

// Все ответы от старых к новым. Supabase отдаёт не больше 1000 строк за запрос, поэтому читаем частями.
export async function loadAttempts() {
  const pageSize = 1000;
  const all = [];
  while (true) {
    const { data, error } = await supabase
      .from('attempts')
      .select('item_id, correct, created_at')
      .order('id')
      .range(all.length, all.length + pageSize - 1);
    if (error) throw error;
    all.push(...data);
    if (data.length < pageSize) return all;
  }
}

// Занятия-страницы без самого HTML: он загружается, когда занятие открывают.
export async function loadLessons() {
  const { data, error } = await supabase
    .from('lessons')
    .select('id, subject, title, topic, created_at')
    .order('created_at', { ascending: false })
    .order('id', { ascending: false });
  if (error) throw error;
  return data;
}

export async function loadLessonHtml(id) {
  const { data, error } = await supabase.from('lessons').select('html').eq('id', id).single();
  if (error) throw error;
  return data.html;
}

// Страницы всех занятий: нужны для поиска по тексту в статистике.
export async function loadLessonPages() {
  const { data, error } = await supabase.from('lessons').select('id, html');
  if (error) throw error;
  return data;
}

// Прохождения занятий от новых к старым.
export async function loadRuns() {
  const { data, error } = await supabase
    .from('lesson_runs')
    .select('id, lesson_id, total, correct, mistakes, details, created_at')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data;
}

export async function saveRun(run) {
  const { data, error } = await supabase
    .from('lesson_runs')
    .insert(run)
    .select('id, lesson_id, total, correct, mistakes, details, created_at')
    .single();
  if (error) throw error;
  return data;
}

export async function loadRecentMistakes(limit = 30) {
  const { data, error } = await supabase
    .from('attempts')
    .select('expected, answer, created_at')
    .eq('correct', false)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data;
}
