import {
  supabase, getUser, signIn, signOut, loadProgress, saveResult, loadAttempts, loadRecentMistakes,
  loadLessons, loadLessonHtml, loadLessonPages, loadRuns, saveRun,
} from './db.js';
import { loadSets, allItems } from './data.js';
import { MAX_BOX, nextState, pickSession, isDue, isDoneToday, shuffle, today } from './srs.js';
import { renderHebrewSpelling } from './exercises/hebrew-spelling.js';
import { dayFigure, drawBrightness, drawConstellation, drawPlanet, randomFigure } from './constellation.js';
import { renderCalendar } from './calendar.js';
import { buildPage, lessonCount, lessonList, lessonScreen, lessonText, runHistory, textKey } from './lessons.js';
import { searchKey } from './hebrew.js';
import { h } from './dom.js';

// Новый тип упражнения: написать render-функцию и добавить её сюда.
const EXERCISES = {
  'hebrew-spelling': renderHebrewSpelling,
};

const app = document.getElementById('app');
const state = { user: null, sets: [], errors: [], progress: new Map(), lessons: [], runs: [] };

// Цвет верхней полосы браузера: ночной для иврита и дневной для английского (фон в css/style.css).
const THEME_COLORS = { night: '#12163a', day: '#bdeaf0' };

function setTheme(name) {
  document.documentElement.dataset.theme = name;
  document.querySelector('meta[name="theme-color"]').content = THEME_COLORS[name];
}

function show(...children) {
  setTheme('night');
  app.replaceChildren(...children.filter(Boolean));
  window.scrollTo(0, 0);
}

function errorBox(...message) {
  return h('div', { class: 'error' }, ...message);
}

function constellation(size, ...args) {
  const el = drawConstellation(...args);
  if (size) el.classList.add(size);
  return el;
}

function wordCount(n) {
  const form = { one: 'слово', few: 'слова' }[new Intl.PluralRules('ru').select(n)] ?? 'слов';
  return `${n} ${form}`;
}

const link = (text, onclick) => h('button', { class: 'link', type: 'button', onclick }, text);

// ---------- Вход ----------

function showLogin() {
  const email = h('input', { type: 'email', autocomplete: 'username', required: true });
  const password = h('input', { type: 'password', autocomplete: 'current-password', required: true });
  const status = h('div', { class: 'error', role: 'alert' });
  const form = h(
    'form',
    {
      onsubmit: async (e) => {
        e.preventDefault();
        status.textContent = '';
        try {
          await signIn(email.value.trim(), password.value);
          await start();
        } catch (err) {
          status.textContent =
            err.code === 'invalid_credentials'
              ? 'Не получилось войти. Проверь email и пароль.'
              : 'Не получилось войти: ' + err.message;
        }
      },
    },
    constellation('medium', dayFigure(), 14, Array(5).fill(true)),
    h('h1', { class: 'title' }, 'Привет!'),
    h('label', {}, 'Email', email),
    h('label', {}, 'Пароль', password),
    status,
    h('div', { class: 'bottom' }, h('button', { class: 'big', type: 'submit' }, 'Войти')),
  );
  show(form);
}

// ---------- Выбор урока ----------

function catPicture() {
  return h('img', { class: 'cat', src: 'lesson/cat.svg', alt: '', width: 115, height: 92 });
}

function hebrewSummary() {
  const items = allItems(state.sets);
  if (items.length === 0) return 'Слов пока нет';
  const { left } = dayProgress(items);
  return left ? `На сегодня ${wordCount(left)}` : 'На сегодня всё повторено';
}

function englishSummary() {
  if (state.lessons.length === 0) return 'Занятий пока нет';
  const done = new Set(state.runs.map((run) => run.lesson_id));
  const fresh = state.lessons.filter((lesson) => !done.has(lesson.id)).length;
  return lessonCount(state.lessons.length) + (fresh ? `, новых:\u00a0${fresh}` : '');
}

function subjectCard(kind, picture, title, note, onclick) {
  return h(
    'button',
    { class: `subject ${kind}`, type: 'button', onclick },
    picture,
    h('span', { class: 'subject-text' }, h('b', {}, title), h('span', {}, note)),
  );
}

function showSubjects() {
  show(
    h(
      'div',
      { class: 'topbar' },
      link('Статистика', () => showStats(showSubjects)),
      link('Выйти', async () => {
        await signOut();
        showLogin();
      }),
    ),
    h('h1', { class: 'today' }, 'Чем займёмся?'),
    subjectCard('hebrew', constellation(null, dayFigure(), 14, Array(14).fill(true)), 'Иврит', hebrewSummary(), showMenu),
    subjectCard('english', catPicture(), 'Английский', englishSummary(), showLessons),
  );
}

// ---------- Английский ----------

function showLessons() {
  show(
    h('div', { class: 'topbar' }, link('К урокам', showSubjects), link('Статистика', () => showStats(showLessons, 'Английский'))),
    h('div', { class: 'meadow' }, catPicture()),
    h('h1', { class: 'today' }, 'Английский'),
    ...lessonList(state.lessons, state.runs, openLesson),
  );
  setTheme('day');
}

async function openLesson(lesson) {
  show(h('p', { class: 'loading' }, 'Загрузка…'));
  setTheme('day');
  try {
    const html = await buildPage(await loadLessonHtml(lesson.id));
    show(
      lessonScreen(lesson, html, {
        save: async (run) => state.runs.unshift(await saveRun(run)),
        onExit: showLessons,
      }),
    );
  } catch (err) {
    show(h('div', { class: 'topbar' }, link('К занятиям', showLessons)), errorBox('Не удалось открыть занятие: ' + err.message));
  }
  setTheme('day');
}

// ---------- Иврит: меню ----------

// День целиком: сколько слов осталось и как отвечены уже пройденные (true — верно с первого раза).
function dayProgress(items) {
  const states = items.map((item) => state.progress.get(item.id));
  const results = states
    .filter((p) => isDoneToday(p))
    .sort((a, b) => new Date(a.last_seen) - new Date(b.last_seen))
    .map((p) => p.box > 1); // ошибка возвращает слово в первую коробку
  return { left: states.filter((p) => isDue(p)).length, results };
}

function todayBlock(items) {
  if (items.length === 0) return [h('h1', { class: 'today' }, 'Слов пока нет')];

  const { left, results } = dayProgress(items);
  if (left === 0) {
    const stars = results.length ? results : Array(14).fill(true);
    return [
      constellation('day', dayFigure(), stars.length, stars),
      h('h1', { class: 'today' }, 'На сегодня всё повторено'),
    ];
  }

  const session = pickSession(items, state.progress);
  return [
    constellation('day', dayFigure(), results.length + left, results, { number: left }),
    h(
      'button',
      { class: 'big', onclick: () => runSession(session, { day: { total: results.length + left, results } }) },
      'Начать',
      session.length < left
        ? h('span', { class: 'big-note' }, `${results.length ? 'следующие' : 'первые'} ${wordCount(session.length)}`)
        : null,
    ),
  ];
}

function showMenu() {
  show(
    h(
      'div',
      { class: 'topbar' },
      link('К урокам', showSubjects),
      link('Статистика', () => showStats(showMenu)),
    ),
    state.errors.length
      ? errorBox(h('b', {}, 'Ошибки в заданиях:'), h('ul', {}, state.errors.map((e) => h('li', {}, e))))
      : null,
    ...todayBlock(allItems(state.sets)),
    state.sets.length ? h('h2', {}, 'Наборы') : null,
    ...state.sets.map((set, i) =>
      h(
        'button',
        {
          class: 'set-button',
          disabled: set.items.length === 0,
          onclick: () => runSession(shuffle(set.items)),
        },
        drawPlanet(i, set.items.length),
        h('span', { class: 'set-title' }, set.title),
        h('span', { class: 'set-count' }, wordCount(set.items.length)),
      ),
    ),
  );
}

// ---------- Занятие ----------

// day — созвездие дня, которое продолжает подход: { total, results }. Без него у занятия своё созвездие.
function runSession(items, { day } = {}) {
  if (items.length === 0) return showMenu();

  const total = items.length;
  const figure = day ? dayFigure() : randomFigure();
  const before = day?.results ?? [];
  const drawSky = (options) =>
    drawConstellation(figure, day?.total ?? total, [...before, ...results], options);
  const queue = [...items];
  const retried = new Set(); // слова с ошибкой повторяются ещё раз в конце занятия
  const results = []; // ответы с первого раза, по одному на звезду
  let done = 0;

  const counter = h('span');
  const sky = h('div');
  const exercise = h('div', { class: 'exercise' });
  const warning = errorBox();

  show(h('div', { class: 'topbar' }, link('В меню', showMenu), counter), sky, exercise, warning);

  function nextItem() {
    if (queue.length === 0) return finish();
    const item = queue.shift();
    const isRetry = done >= total;
    counter.textContent = isRetry ? `Повтор ${done - total + 1} из ${retried.size}` : `${done + 1} из ${total}`;
    sky.replaceChildren(drawSky());
    window.scrollTo(0, 0);

    EXERCISES[item.type](exercise, item, {
      onAnswer: (correct) => {
        if (isRetry) return null;
        results.push(correct);
        sky.replaceChildren(drawSky({ sparkle: correct }));
        return correct ? null : 'Слово ещё раз встретится в конце';
      },
      onDone: ({ correct, answer }) => {
        done++;
        if (!isRetry) {
          const newState = nextState(state.progress.get(item.id), correct);
          state.progress.set(item.id, { item_id: item.id, ...newState });
          saveResult(state.user.id, item.id, newState, { expected: item.parsed.plain, answer, correct }).catch(
            (err) => (warning.textContent = 'Результат не сохранился: ' + err.message),
          );
          if (!correct) {
            retried.add(item.id);
            queue.push(item);
          }
        }
        nextItem();
      },
    });
  }

  function finish() {
    const correct = results.filter(Boolean).length;
    const picture = drawSky();
    picture.classList.add('large');
    show(
      h('h1', { class: 'title' }, correct === total ? 'Отлично!' : 'Готово!'),
      picture,
      h('p', { class: 'score' }, `${correct} из ${total}`),
      h('p', { class: 'subtitle' }, 'Правильно с первого раза'),
      warning,
      h('div', { class: 'bottom' }, h('button', { class: 'big', onclick: showMenu }, 'В меню')),
    );
  }

  nextItem();
}

// ---------- Статистика (для мамы) ----------

// Заголовок — текст или готовый <th>.
function table(headers, rows) {
  return h(
    'div',
    { class: 'table-box' },
    h(
      'table',
      {},
      h('thead', {}, h('tr', {}, headers.map((head) => (head instanceof Node ? head : h('th', { scope: 'col' }, head))))),
      h('tbody', {}, rows.map((cells) => h('tr', {}, cells.map((cell) => h('td', {}, cell))))),
    ),
  );
}

const hebrew = (text, extra = '') => h('bdi', { class: `he ${extra}`, lang: 'he' }, text);

function shortDate(date) {
  return `${date.getDate()}.${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function wordRow({ item, p }) {
  const wrong = p?.wrong_count ?? 0;
  const answers = wrong + (p?.correct_count ?? 0);
  return [
    hebrew(item.parsed.plain),
    p ? drawBrightness(p.box, MAX_BOX) : h('span', { class: 'new' }, 'новое'),
    answers ? `${wrong} из ${answers}` : '—',
    isDue(p) ? 'сегодня' : shortDate(new Date(`${p.due_date}T00:00`)),
  ];
}

// Показывает «Загрузка…», потом результат render(данные) или ошибку.
function loadInto(el, load, render) {
  el.replaceChildren(h('p', { class: 'muted' }, 'Загрузка…'));
  load()
    .then((data) => el.replaceChildren(render(data)))
    .catch((err) => el.replaceChildren(errorBox('Не удалось загрузить: ' + err.message)));
  return el;
}

function calendarTab() {
  return [loadInto(h('div'), loadAttempts, (attempts) => renderCalendar(attempts, state.runs, state.lessons))];
}

const ROWS_PER_PAGE = 20;

// Список с поиском: сначала первые 20 строк, по кнопке — ещё по 20.
// rowText(row) — текст, по которому ищем; toKey — приводит текст и запрос к одному виду;
// render(rows, update) — элементы для найденных строк; update() рисует список заново, если изменился порядок rows.
function searchList({ label, rows, toKey, rowText, render }) {
  const keys = new Map(rows.map((row) => [row, toKey(rowText(row))]));
  let limit = ROWS_PER_PAGE;
  const list = h('div');
  const more = h('button', {
    class: 'link',
    type: 'button',
    onclick: () => {
      limit += ROWS_PER_PAGE;
      update();
    },
  });
  const search = h('input', {
    type: 'search',
    class: 'search',
    dir: 'auto',
    placeholder: label,
    'aria-label': label,
    autocomplete: 'off',
    oninput: () => {
      limit = ROWS_PER_PAGE;
      update();
    },
  });

  function update() {
    const query = toKey(search.value);
    const found = rows.filter((row) => keys.get(row).includes(query));
    const left = found.length - limit;
    list.replaceChildren(
      ...(query && found.length === 0
        ? [h('p', { class: 'muted' }, 'Ничего не нашлось.')]
        : render(found.slice(0, limit), update)),
    );
    more.hidden = left <= 0;
    more.textContent = `Показать ещё ${Math.min(left, ROWS_PER_PAGE)} из ${left}`;
  }

  update();
  return [search, list, more];
}

const byBox = (a, b) => (a.p?.box ?? 0) - (b.p?.box ?? 0);
const byMistakes = (a, b) => (a.p?.wrong_count ?? -1) - (b.p?.wrong_count ?? -1);
// Новое слово можно учить уже сегодня, поэтому оно стоит перед завтрашними.
const dueDate = ({ p }) => p?.due_date ?? today();

// Столбцы таблицы слов. compare — порядок по возрастанию; descFirst — первое нажатие сортирует по убыванию.
const WORD_COLUMNS = [
  { title: 'Слово', compare: (a, b) => a.item.parsed.plain.localeCompare(b.item.parsed.plain, 'he') },
  { title: 'Яркость', compare: byBox },
  { title: 'Ошибки', compare: byMistakes, descFirst: true },
  { title: 'Повторить', compare: (a, b) => dueDate(a).localeCompare(dueDate(b)) },
];

function wordsTab() {
  const rows = allItems(state.sets).map((item) => ({ item, p: state.progress.get(item.id) }));
  let sorted; // столбец, по которому отсортирована таблица
  let desc;

  // При равенстве выше слова, где больше ошибок, потом менее яркие.
  function sortBy(column) {
    desc = column === sorted ? !desc : Boolean(column.descFirst);
    sorted = column;
    rows.sort((a, b) => (desc ? -1 : 1) * column.compare(a, b) || byMistakes(b, a) || byBox(a, b));
  }

  function sortHeader(column, update) {
    const active = column === sorted;
    const onclick = () => {
      sortBy(column);
      update();
      document.querySelector('th[aria-sort] button').focus(); // таблица нарисована заново, возвращаем фокус
    };
    return h(
      'th',
      { scope: 'col', 'aria-sort': active && (desc ? 'descending' : 'ascending') },
      h('button', { class: 'sort', type: 'button', onclick }, column.title),
    );
  }

  sortBy(WORD_COLUMNS.find((column) => column.title === 'Повторить'));
  return [
    ...searchList({
      label: 'Найти слово',
      rows,
      toKey: searchKey,
      rowText: ({ item }) => item.parsed.plain,
      render: (found, update) => [table(WORD_COLUMNS.map((column) => sortHeader(column, update)), found.map(wordRow))],
    }),
    h('p', { class: 'muted' }, 'Чем ярче слово, тем лучше оно выучено и тем реже повторяется.'),
    h('h2', {}, 'Последние ошибки'),
    loadInto(h('div'), loadRecentMistakes, (list) =>
      list.length
        ? table(
            ['Написала', 'Правильно', 'Когда'],
            list.map((m) => [hebrew(m.answer, 'wrong'), hebrew(m.expected), shortDate(new Date(m.created_at))]),
          )
        : h('p', { class: 'muted' }, 'Ошибок пока нет.'),
    ),
  ];
}

// Каждое прохождение — отдельная строка. Поиск идёт по названию, теме, тексту занятия и ошибкам.
function englishTab() {
  if (state.runs.length === 0) return [h('p', { class: 'muted' }, 'Занятий ещё не было.')];
  return [
    loadInto(h('div'), loadLessonPages, (pages) => {
      const texts = new Map(pages.map(({ id, html }) => [id, lessonText(html)]));
      const lessons = new Map(state.lessons.map((lesson) => [lesson.id, lesson]));
      const list = searchList({
        label: 'Найти занятие',
        rows: state.runs,
        toKey: textKey,
        rowText: (run) => {
          const lesson = lessons.get(run.lesson_id);
          const mistakes = run.details.flatMap((m) => [m.wrote, m.right]);
          return [lesson?.title, lesson?.topic, texts.get(run.lesson_id), ...mistakes].filter(Boolean).join('\n');
        },
        render: (found) => runHistory(state.lessons, found),
      });
      return h('div', {}, list);
    }),
  ];
}

const STATS_TABS = [
  { title: 'Календарь', render: calendarTab },
  { title: 'Иврит', render: wordsTab },
  { title: 'Английский', render: englishTab },
];

// back — экран, с которого открыли статистику.
function showStats(back, title = STATS_TABS[0].title) {
  const content = h('div', { class: 'stats' });
  const buttons = STATS_TABS.map((tab) => h('button', { type: 'button', onclick: () => open(tab) }, tab.title));

  function open(tab) {
    buttons.forEach((button, i) => button.setAttribute('aria-pressed', STATS_TABS[i] === tab));
    content.replaceChildren(...tab.render());
  }

  open(STATS_TABS.find((tab) => tab.title === title));
  show(
    h('div', { class: 'topbar' }, h('h1', {}, 'Статистика'), link('Назад', back)),
    h('div', { class: 'tabs' }, buttons),
    content,
  );
}

// ---------- Запуск ----------

async function start() {
  state.user = await getUser();
  if (!state.user) return showLogin();

  show(h('p', { class: 'loading' }, 'Загрузка…'));
  try {
    const [{ sets, errors }, progress, lessons, runs] = await Promise.all([loadSets(), loadProgress(), loadLessons(), loadRuns()]);
    Object.assign(state, { sets, errors, progress, lessons, runs });
    showSubjects();
  } catch (err) {
    show(errorBox('Не удалось загрузить данные: ' + err.message));
  }
}

supabase.auth.onAuthStateChange((event) => {
  if (event === 'SIGNED_OUT') showLogin();
});

start();
