import { supabase, getUser, signIn, signOut, loadProgress, saveResult, loadAttempts, loadRecentMistakes } from './db.js';
import { loadSets, allItems } from './data.js';
import { MAX_BOX, nextState, pickSession, isDue, isDoneToday, shuffle } from './srs.js';
import { renderHebrewSpelling } from './exercises/hebrew-spelling.js';
import { dayFigure, drawBrightness, drawConstellation, drawPlanet, randomFigure } from './constellation.js';
import { renderCalendar } from './calendar.js';
import { searchKey } from './hebrew.js';
import { h } from './dom.js';

// Новый тип упражнения: написать render-функцию и добавить её сюда.
const EXERCISES = {
  'hebrew-spelling': renderHebrewSpelling,
};

const app = document.getElementById('app');
const state = { user: null, sets: [], errors: [], progress: new Map() };

function show(...children) {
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

// ---------- Меню ----------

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
      link('Статистика', showStats),
      link('Выйти', async () => {
        await signOut();
        showLogin();
      }),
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

function table(headers, rows) {
  return h(
    'div',
    { class: 'table-box' },
    h(
      'table',
      {},
      h('thead', {}, h('tr', {}, headers.map((text) => h('th', { scope: 'col' }, text)))),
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
  return [loadInto(h('div'), loadAttempts, renderCalendar)];
}

const WORDS_PER_PAGE = 20;

// Таблица слов с поиском: сначала первые 20, по кнопке — ещё по 20.
function wordList(rows) {
  let limit = WORDS_PER_PAGE;
  const list = h('div');
  const more = h('button', {
    class: 'link',
    type: 'button',
    onclick: () => {
      limit += WORDS_PER_PAGE;
      update();
    },
  });
  const search = h('input', {
    type: 'search',
    class: 'search',
    dir: 'auto',
    placeholder: 'Найти слово',
    'aria-label': 'Найти слово',
    autocomplete: 'off',
    oninput: () => {
      limit = WORDS_PER_PAGE;
      update();
    },
  });

  function update() {
    const query = searchKey(search.value);
    const found = rows.filter(({ item }) => searchKey(item.parsed.plain).includes(query));
    const left = found.length - limit;
    list.replaceChildren(
      query && found.length === 0
        ? h('p', { class: 'muted' }, 'Ничего не нашлось.')
        : table(['Слово', 'Яркость', 'Ошибки', 'Повторить'], found.slice(0, limit).map(wordRow)),
    );
    more.hidden = left <= 0;
    more.textContent = `Показать ещё ${Math.min(left, WORDS_PER_PAGE)} из ${left}`;
  }

  update();
  return [search, list, more];
}

function wordsTab() {
  const rows = allItems(state.sets)
    .map((item) => ({ item, p: state.progress.get(item.id) }))
    .sort(
      (a, b) =>
        (b.p?.wrong_count ?? -1) - (a.p?.wrong_count ?? -1) || (a.p?.box ?? 0) - (b.p?.box ?? 0),
    );
  return [
    ...wordList(rows),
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

const STATS_TABS = [
  { title: 'Календарь', render: calendarTab },
  { title: 'Слова', render: wordsTab },
];

function showStats() {
  const content = h('div', { class: 'stats' });
  const buttons = STATS_TABS.map((tab) => h('button', { type: 'button', onclick: () => open(tab) }, tab.title));

  function open(tab) {
    buttons.forEach((button, i) => button.setAttribute('aria-pressed', STATS_TABS[i] === tab));
    content.replaceChildren(...tab.render());
  }

  open(STATS_TABS[0]);
  show(
    h('div', { class: 'topbar' }, h('h1', {}, 'Статистика'), link('В меню', showMenu)),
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
    const [{ sets, errors }, progress] = await Promise.all([loadSets(), loadProgress()]);
    Object.assign(state, { sets, errors, progress });
    showMenu();
  } catch (err) {
    show(errorBox('Не удалось загрузить данные: ' + err.message));
  }
}

supabase.auth.onAuthStateChange((event) => {
  if (event === 'SIGNED_OUT') showLogin();
});

start();
