// Календарь занятий: звезда у каждого дня с занятиями, а под календарём — подробности выбранного дня.

import { dateKey, today } from './srs.js';
import { starPoints } from './constellation.js';
import { lessonCount, mistakeText, plural } from './lessons.js';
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
  return new Map([...days].map(([key, { ids, fresh, wrong }]) => [key, { words: ids.size, fresh, wrong, runs: [] }]));
}

// Добавляет к дням прохождения занятий по английскому.
function addLessons(days, runs) {
  for (const run of runs) {
    const key = dateKey(new Date(run.created_at));
    if (!days.has(key)) days.set(key, { words: 0, fresh: 0, wrong: 0, runs: [] });
    days.get(key).runs.push(run);
  }
  return days;
}

// Звезда предмета: у иврита жёлтая четырёхконечная, у английского бирюзовая пятиконечная.
function drawStar(subject, size) {
  const shape =
    subject === 'hebrew'
      ? `<polygon points="${starPoints(12, 12, 11)}"/>`
      : '<path d="M12 1.5L15.1 8.7L23 9.4L17 14.6L18.8 22.3L12 18.2L5.2 22.3L7 14.6L1 9.4L8.9 8.7Z"/>';
  const el = h('span', { class: `day-star ${subject}` });
  el.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">${shape}</svg>`;
  return el;
}

function dayStars({ words, runs }) {
  const both = words && runs.length;
  return h(
    'span',
    { class: 'cal-star' },
    words ? drawStar('hebrew', both ? 17 : 22) : null,
    runs.length ? drawStar('english', both ? 16 : 20) : null,
  );
}

function legend() {
  return h(
    'div',
    { class: 'legend' },
    h('span', {}, drawStar('hebrew', 16), 'иврит'),
    h('span', {}, drawStar('english', 15), 'английский'),
  );
}

const longDate = (date) => date.toLocaleDateString('ru', { day: 'numeric', month: 'long' });

function dayTitle(date) {
  if (dateKey(date) === today()) return `Сегодня, ${longDate(date)}`;
  return `${longDate(date)}, ${date.toLocaleDateString('ru', { weekday: 'long' })}`;
}

const wordText = (n) => plural(n, 'слово', 'слова', 'слов');

function cardLine(title, note, mistakes) {
  return h(
    'div',
    { class: 'day-line' },
    h('span', {}, h('b', {}, title), note ? h('small', {}, note) : null),
    h('span', { class: mistakes ? 'wrong' : 'clean' }, mistakeText(mistakes)),
  );
}

function subjectCard(subject, title, picture, lines) {
  return h(
    'div',
    { class: `day-card ${subject}` },
    h('h4', {}, title, h('img', { src: picture, alt: '', height: 38 })),
    lines,
  );
}

// Под календарём у каждого предмета своя карточка.
function dayCards(date, counts, lessonsById) {
  const title = h('h3', {}, dayTitle(date));
  if (!counts) return [title, h('p', { class: 'muted' }, 'Занятий ещё не было')];
  const { words, fresh, wrong, runs } = counts;
  return [
    title,
    words
      ? subjectCard('hebrew', 'Иврит', 'icons/constellation.svg', [
          cardLine(wordText(words), fresh ? plural(fresh, 'новое', 'новых', 'новых') : 'без новых', wrong),
        ])
      : null,
    runs.length
      ? subjectCard('english', 'Английский', 'lesson/cat.svg', runs.map((run) => {
          const lesson = lessonsById.get(run.lesson_id);
          return cardLine(lesson?.title ?? 'Занятие', lesson?.topic, run.mistakes);
        }))
      : null,
  ].filter(Boolean);
}

// attempts — ответы по ивриту от старых к новым, runs — прохождения занятий по английскому от новых к старым.
// Один месяц с кнопками «назад» и «вперёд»: от месяца первого занятия до текущего.
export function renderCalendar(attempts, runs, lessons) {
  const days = addLessons(countByDay(attempts), runs);
  const now = new Date();
  const lastMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const first = new Date(Math.min(now, ...[attempts[0], runs.at(-1)].filter(Boolean).map((row) => new Date(row.created_at))));
  const firstMonth = new Date(first.getFullYear(), first.getMonth(), 1);
  let month = lastMonth;

  const title = h('h2', { 'aria-live': 'polite' });
  const grid = h('div', { class: 'calendar' });
  const card = h('section', { class: 'day', 'aria-live': 'polite' });
  const lessonsById = new Map(lessons.map((lesson) => [lesson.id, lesson]));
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
    const words = counts
      ? [
          counts.words ? `иврит, ${wordText(counts.words)}` : null,
          counts.runs.length ? `английский, ${lessonCount(counts.runs.length)}` : null,
        ].filter(Boolean).join(', ')
      : 'занятий ещё не было';
    const el = h(
      'button',
      { class: 'cal-day', type: 'button', 'aria-label': `${longDate(date)}: ${words}`, onclick: () => select(date) },
      number,
      counts ? dayStars(counts) : h('span', { class: 'cal-star empty' }),
    );
    return { date, el, selectable: true };
  }

  let cells = [];

  function select(date) {
    const key = dateKey(date);
    for (const cell of cells) {
      if (cell.selectable) cell.el.setAttribute('aria-pressed', dateKey(cell.date) === key);
    }
    card.replaceChildren(...dayCards(date, days.get(key), lessonsById));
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
  return h('div', {}, h('div', { class: 'month' }, prev, title, next), grid, legend(), card);
}
