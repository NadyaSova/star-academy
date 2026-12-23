// Календарь занятий: сколько слов было в каждый день, сколько из них новых и сколько ошибок.

import { dateKey, today } from './srs.js';
import { h } from './dom.js';

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

// Ответы (от старых к новым) -> Map: 'ГГГГ-ММ-ДД' -> { words, fresh, wrong }.
// Слово считается за день один раз; новое — если это был самый первый ответ на него.
export function countByDay(attempts) {
  const seen = new Set();
  const days = new Map();
  for (const { item_id, correct, created_at } of attempts) {
    const key = dateKey(new Date(created_at));
    if (!days.has(key)) days.set(key, { ids: new Set(), fresh: 0, wrong: 0 });
    const day = days.get(key);
    day.ids.add(item_id);
    if (!seen.has(item_id)) day.fresh++;
    if (!correct) day.wrong++;
    seen.add(item_id);
  }
  return new Map([...days].map(([key, { ids, fresh, wrong }]) => [key, { words: ids.size, fresh, wrong }]));
}

function dayCell(date, counts) {
  const key = dateKey(date);
  const label = date.toLocaleDateString('ru', { day: 'numeric', month: 'long' });
  return h(
    'div',
    { class: `day${counts ? ' active' : ''}${key === today() ? ' today-cell' : ''}`, role: 'listitem' },
    h('span', { class: 'day-date', 'aria-label': label }, date.getDate()),
    counts && [
      h('span', { class: 'day-words', 'aria-label': `всего слов: ${counts.words}` }, counts.words),
      h(
        'span',
        { class: 'day-details' },
        counts.fresh > 0 && h('span', { class: 'day-fresh', 'aria-label': `новых: ${counts.fresh}` }, `+${counts.fresh}`),
        counts.wrong > 0 && h('span', { class: 'day-wrong', 'aria-label': `ошибок: ${counts.wrong}` }, `×${counts.wrong}`),
      ),
    ],
  );
}

// Один месяц с кнопками «назад» и «вперёд»: от месяца первого занятия до текущего.
export function renderCalendar(attempts) {
  const days = countByDay(attempts);
  const now = new Date();
  const lastMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const first = attempts.length ? new Date(attempts[0].created_at) : now;
  const firstMonth = new Date(first.getFullYear(), first.getMonth(), 1);
  let month = lastMonth;

  const title = h('h2', { 'aria-live': 'polite' });
  const grid = h('div', { class: 'calendar', role: 'list' });
  const prev = h('button', { class: 'month-button', type: 'button', 'aria-label': 'Предыдущий месяц', onclick: () => move(-1) }, '‹');
  const next = h('button', { class: 'month-button', type: 'button', 'aria-label': 'Следующий месяц', onclick: () => move(1) }, '›');

  function move(n) {
    month = new Date(month.getFullYear(), month.getMonth() + n, 1);
    draw();
  }

  function draw() {
    const year = month.getFullYear();
    const index = month.getMonth();
    const name = month.toLocaleDateString('ru', { month: 'long' });
    title.textContent = `${name[0].toUpperCase()}${name.slice(1)} ${year}`;
    prev.disabled = month <= firstMonth;
    next.disabled = month >= lastMonth;

    const emptyCells = (month.getDay() + 6) % 7; // неделя начинается с понедельника
    const length = new Date(year, index + 1, 0).getDate();
    grid.replaceChildren(
      ...WEEKDAYS.map((day) => h('div', { class: 'weekday', 'aria-hidden': 'true' }, day)),
      ...Array.from({ length: emptyCells }, () => h('div', { 'aria-hidden': 'true' })),
      ...Array.from({ length }, (_, i) => {
        const date = new Date(year, index, i + 1);
        return dayCell(date, days.get(dateKey(date)));
      }),
    );
  }

  draw();
  return h(
    'div',
    {},
    h('div', { class: 'month' }, prev, title, next),
    grid,
    h(
      'p',
      { class: 'muted legend' },
      h('span', {}, h('b', { class: 'day-words' }, '12'), ' всего слов'),
      h('span', {}, h('b', { class: 'day-fresh' }, '+3'), ' новых'),
      h('span', {}, h('b', { class: 'day-wrong' }, '×2'), ' ошибок'),
    ),
  );
}
