// Занятия-страницы (английский): список, показ занятия в рамке и история прохождений.
// Занятие — готовая HTML-страница из таблицы lessons. Она открывается в изолированной рамке
// и сообщает о ходе через postMessage: progress, finish, exit (см. lesson/lesson.js).

import { h } from './dom.js';

export function plural(n, one, few, many) {
  return `${n} ${{ one, few }[new Intl.PluralRules('ru').select(n)] ?? many}`;
}

export const lessonCount = (n) => plural(n, 'занятие', 'занятия', 'занятий');
export const mistakeText = (n) => (n === 0 ? 'без ошибок' : plural(n, 'ошибка', 'ошибки', 'ошибок'));
const longDate = (date) => date.toLocaleDateString('ru', { day: 'numeric', month: 'long' });
const time = (date) => date.toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' });

function drawStar(done) {
  const el = h('span', { class: `lesson-star ${done ? 'done' : ''}` });
  el.innerHTML = `<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M20 5L24.7 15.5L36.2 16.700L27.6 24.500L30 35.700L20 30L10 35.700L12.4 24.500L3.8 16.700L15.3 15.500Z"/></svg>`;
  return el;
}

// runs — прохождения от новых к старым.
export function lessonList(lessons, runs, onOpen) {
  if (lessons.length === 0) return [h('p', { class: 'muted' }, 'Занятий пока нет.')];
  return lessons.map((lesson) => {
    const own = runs.filter((run) => run.lesson_id === lesson.id);
    const last = own[0];
    return h(
      'button',
      { class: 'lesson-card', type: 'button', onclick: () => onOpen(lesson) },
      drawStar(Boolean(last)),
      h(
        'span',
        { class: 'lesson-text' },
        h('b', {}, lesson.title),
        lesson.topic ? h('span', {}, lesson.topic) : null,
        h(
          'span',
          { class: 'lesson-last' },
          last ? `${longDate(new Date(last.created_at))}, ${mistakeText(last.mistakes)}` : 'Новое',
          own.length > 1 ? ` · пройдено ${plural(own.length, 'раз', 'раза', 'раз')}` : null,
        ),
      ),
    );
  });
}

async function loadText(path) {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`нет файла ${path}`);
  return res.text();
}

// Вставляет общий стиль, механику и кошку прямо в страницу: изолированная рамка не всегда может загрузить их сама.
export async function buildPage(html) {
  const [css, js, cat] = await Promise.all(['lesson/lesson.css', 'lesson/lesson.js', 'lesson/cat.svg'].map(loadText));
  const catUrl = 'data:image/svg+xml,' + encodeURIComponent(cat);
  return html
    .replace(/<link[^>]*href="lesson\/lesson\.css"[^>]*>/, () => `<style>${css}</style>`)
    .replace(/<script[^>]*src="lesson\/lesson\.js"[^>]*><\/script>/, () => `<script>${js.replace('lesson/cat.svg', () => catUrl)}</script>`);
}

const count = (value) => (Number.isInteger(value) && value >= 0 ? value : 0);

// Приводит отчёт страницы к строке таблицы lesson_runs.
function toRun(lesson, { startedAt, total, correct, mistakes, details }) {
  const started = new Date(startedAt);
  return {
    lesson_id: lesson.id,
    started_at: Number.isNaN(started.getTime()) ? null : started.toISOString(),
    total: count(total),
    correct: Math.min(count(correct), count(total)),
    mistakes: count(mistakes),
    details: Array.isArray(details) ? details : [],
  };
}

// save(run) — сохранить прохождение, возвращает промис. onExit — вернуться к списку.
export function lessonScreen(lesson, html, { save, onExit }) {
  const progress = h('span', { 'aria-live': 'polite' });
  const warning = h('div', { class: 'lesson-warning', role: 'alert', hidden: true });
  // Без allow-same-origin страница не видит ни сессию, ни базу.
  const frame = h('iframe', { class: 'lesson-frame', title: lesson.title, sandbox: 'allow-scripts', srcdoc: html });
  frame.addEventListener('load', () => frame.focus()); // чтобы в занятии сразу можно было печатать

  function trySave(run) {
    warning.hidden = true;
    save(run).catch((err) => {
      warning.hidden = false;
      warning.replaceChildren(
        `Результат не сохранился: ${err.message} `,
        h('button', { class: 'link', type: 'button', onclick: () => trySave(run) }, 'Сохранить ещё раз'),
      );
    });
  }

  function onMessage(event) {
    if (!frame.isConnected) return window.removeEventListener('message', onMessage);
    if (event.source !== frame.contentWindow) return;
    const { lesson: type, ...data } = event.data ?? {};
    if (type === 'progress') progress.textContent = String(data.text ?? '');
    if (type === 'finish') trySave(toRun(lesson, data));
    if (type === 'exit') onExit();
  }
  window.addEventListener('message', onMessage);

  return h(
    'div',
    { class: 'lesson-screen' },
    h('div', { class: 'topbar' }, h('button', { class: 'link', type: 'button', onclick: onExit }, 'К занятиям'), progress),
    warning,
    frame,
  );
}

function runDetails(run) {
  const list = Array.isArray(run.details) ? run.details : [];
  if (list.length === 0) return h('p', { class: 'muted' }, 'Ошибок не было.');
  return h(
    'ul',
    {},
    list.map((m) =>
      h('li', { lang: 'en' }, h('span', { class: 'wrong' }, m.wrote), ' → ', m.right, m.count > 1 ? h('span', { class: 'muted' }, ` (${plural(m.count, 'ошибка', 'ошибки', 'ошибок')})`) : null),
    ),
  );
}

// Текст занятия для поиска: строки из заданий без кода и названий типов, на месте пропуска — правильный ответ.
export function lessonText(html) {
  const tasks = html
    .slice(html.indexOf('Lesson.start'))
    .replace(/type:\s*(['"]).*?\1/g, '')
    .replace(/___(?=.*?answer:\s*(['"])(.*?)\1)/g, '$2');
  const strings = tasks.match(/'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`/g) ?? [];
  return strings.map((text) => text.slice(1, -1).replace(/\\(.)/g, '$1')).join('\n').replace(/<[^>]*>/g, ' ');
}

// Для поиска: без учёта регистра, ё как е, любой апостроф как прямой.
export const textKey = (text) => text.trim().toLowerCase().replaceAll('ё', 'е').replace(/[’‘]/g, "'");

// История для мамы: каждое прохождение, по нажатию — сами ошибки.
export function runHistory(lessons, runs) {
  const byId = new Map(lessons.map((lesson) => [lesson.id, lesson]));
  return runs.map((run) => {
    const date = new Date(run.created_at);
    const lesson = byId.get(run.lesson_id);
    return h(
      'details',
      { class: 'run' },
      h(
        'summary',
        {},
        h('b', {}, lesson?.title ?? 'Занятие'),
        h('span', { class: run.mistakes ? 'wrong' : 'clean' }, mistakeText(run.mistakes)),
        h('span', { class: 'run-info' }, `${longDate(date)}, ${time(date)} · с первого раза ${run.correct} из ${run.total}`),
      ),
      runDetails(run),
    );
  });
}
