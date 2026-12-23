// Календарь занятий: звезда у каждого дня с занятиями, а под календарём — подробности выбранного дня.

import { dateKey, today } from './srs.js';
import { starPoints } from './constellation.js';
import { h } from './dom.js';

const WEEKDAYS = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];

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

// Чем больше слов за день, тем крупнее звезда.
function drawDayStar(words) {
  const radius = words > 20 ? 15 : words > 10 ? 11 : 8;
  const el = document.createElement('span');
  el.className = 'cal-star';
  el.innerHTML = `<svg viewBox="0 0 32 32" aria-hidden="true"><polygon class="c-star" points="${starPoints(16, 16, radius)}"/></svg>`;
  return el;
}

function plural(n, one, few, many) {
  return { one, few }[new Intl.PluralRules('ru').select(n)] ?? many;
}

const longDate = (date) => date.toLocaleDateString('ru', { day: 'numeric', month: 'long' });

function dayTitle(date) {
  if (dateKey(date) === today()) return `Сегодня, ${longDate(date)}`;
  return `${longDate(date)}, ${date.toLocaleDateString('ru', { weekday: 'long' })}`;
}

function fact(kind, number, text) {
  return h('div', { class: `fact ${kind}` }, h('b', {}, number), h('span', {}, text));
}

function dayCard(date, counts) {
  return [
    h('h3', {}, dayTitle(date)),
    counts
      ? h(
          'div',
          { class: 'facts' },
          fact('all', counts.words, plural(counts.words, 'слово', 'слова', 'слов')),
          fact('fresh', counts.fresh, plural(counts.fresh, 'новое', 'новых', 'новых')),
          fact('wrong', counts.wrong, plural(counts.wrong, 'ошибка', 'ошибки', 'ошибок')),
        )
      : h('p', { class: 'muted' }, 'Занятий ещё не было'),
  ];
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
  const grid = h('div', { class: 'calendar' });
  const card = h('section', { class: 'day-card', 'aria-live': 'polite' });
  const prev = h('button', { class: 'month-button', type: 'button', 'aria-label': 'Предыдущий месяц', onclick: () => move(-1) }, '‹');
  const next = h('button', { class: 'month-button', type: 'button', 'aria-label': 'Следующий месяц', onclick: () => move(1) }, '›');

  function move(n) {
    month = new Date(month.getFullYear(), month.getMonth() + n, 1);
    draw();
  }

  // Выбрать можно день с занятиями и сегодняшний.
  function dayCell(date) {
    const key = dateKey(date);
    const counts = days.get(key);
    const number = h('span', {}, date.getDate());
    if (!counts && key !== today()) {
      const mark = key < today() ? h('span', { class: 'cal-star empty' }) : null;
      return { date, el: h('div', { class: 'cal-day' }, number, mark) };
    }
    const words = counts ? `${counts.words} ${plural(counts.words, 'слово', 'слова', 'слов')}` : 'занятий ещё не было';
    const el = h(
      'button',
      { class: 'cal-day', type: 'button', 'aria-label': `${longDate(date)}: ${words}`, onclick: () => select(date) },
      number,
      counts ? drawDayStar(counts.words) : h('span', { class: 'cal-star empty' }),
    );
    return { date, el, selectable: true };
  }

  let cells = [];

  function select(date) {
    const key = dateKey(date);
    for (const cell of cells) {
      if (cell.selectable) cell.el.setAttribute('aria-pressed', dateKey(cell.date) === key);
    }
    card.replaceChildren(...dayCard(date, days.get(key)));
  }

  function draw() {
    const year = month.getFullYear();
    const index = month.getMonth();
    const name = month.toLocaleDateString('ru', { month: 'long' });
    title.textContent = `${name[0].toUpperCase()}${name.slice(1)} ${year}`;
    prev.disabled = month <= firstMonth;
    next.disabled = month >= lastMonth;

    const emptyCells = month.getDay(); // неделя начинается с воскресенья
    const length = new Date(year, index + 1, 0).getDate();
    cells = Array.from({ length }, (_, i) => dayCell(new Date(year, index, i + 1)));
    grid.replaceChildren(
      ...WEEKDAYS.map((day) => h('div', { class: 'weekday', 'aria-hidden': 'true' }, day)),
      ...Array.from({ length: emptyCells }, () => h('div', { 'aria-hidden': 'true' })),
      ...cells.map((cell) => cell.el),
    );

    // Сразу открыт последний день: сегодня, а в прошлых месяцах — последний день с занятиями.
    const last = cells.filter((cell) => cell.selectable).at(-1);
    card.hidden = !last;
    if (last) select(last.date);
  }

  draw();
  return h('div', {}, h('div', { class: 'month' }, prev, title, next), grid, card);
}
