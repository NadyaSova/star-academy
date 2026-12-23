import { supabase, getUser, signIn, signOut, loadProgress, saveResult, loadRecentMistakes } from './db.js';
import { loadSets, allItems } from './data.js';
import { nextState, pickSession, isDue, shuffle } from './srs.js';
import { renderHebrewSpelling } from './exercises/hebrew-spelling.js';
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

function errorBox(message) {
  return h('div', { class: 'card error' }, message);
}

// ---------- Вход ----------

function showLogin(message) {
  const email = h('input', { type: 'email', placeholder: 'Email', autocomplete: 'username', required: true });
  const password = h('input', {
    type: 'password',
    placeholder: 'Пароль',
    autocomplete: 'current-password',
    required: true,
  });
  const status = h('div', { class: 'error' }, message ?? '');
  const form = h(
    'form',
    {
      class: 'card',
      onsubmit: async (e) => {
        e.preventDefault();
        status.textContent = '';
        try {
          await signIn(email.value.trim(), password.value);
          await start();
        } catch (err) {
          status.textContent = 'Не получилось войти: ' + err.message;
        }
      },
    },
    h('h1', {}, 'Привет! 👋'),
    email,
    password,
    h('button', { class: 'big', type: 'submit' }, 'Войти'),
    status,
  );
  show(form);
}

// ---------- Меню ----------

function showMenu() {
  const items = allItems(state.sets);
  const due = items.filter((i) => isDue(state.progress.get(i.id))).length;

  show(
    h(
      'div',
      { class: 'topbar' },
      h('h1', {}, 'Тренировка'),
      h('button', { class: 'secondary', onclick: async () => { await signOut(); showLogin(); } }, 'Выйти'),
    ),
    state.errors.length
      ? errorBox(h('div', {}, h('b', {}, 'Ошибки в заданиях:'), h('ul', {}, state.errors.map((e) => h('li', {}, e)))))
      : null,
    h(
      'div',
      { class: 'card' },
      h(
        'button',
        {
          class: 'big',
          disabled: due === 0,
          onclick: () => runSession(pickSession(items, state.progress), 'Повторение'),
        },
        items.length === 0
          ? 'Слов пока нет'
          : due
            ? `Повторение на сегодня (${Math.min(due, 20)})`
            : 'На сегодня всё повторено ✅',
      ),
    ),
    h(
      'div',
      { class: 'card' },
      h('h2', {}, 'Наборы'),
      state.sets.map((set) =>
        h(
          'button',
          {
            class: 'set-button secondary',
            disabled: set.items.length === 0,
            onclick: () => runSession(shuffle(set.items), set.title),
          },
          `${set.title} (${set.items.length})`,
        ),
      ),
    ),
    h('button', { class: 'secondary', onclick: showStats }, '📊 Статистика'),
  );
}

// ---------- Занятие ----------

function runSession(items, title) {
  if (items.length === 0) return showMenu();

  const queue = [...items];
  const retried = new Set(); // слова с ошибкой повторяются ещё раз в конце занятия
  let firstTryCorrect = 0;
  let done = 0;

  const bar = h('div');
  const counter = h('span', { class: 'muted' });
  const exercise = h('div');
  const warning = h('div', { class: 'error' });

  show(
    h(
      'div',
      { class: 'topbar' },
      h('b', {}, title),
      counter,
      h('button', { class: 'secondary', onclick: showMenu }, 'В меню'),
    ),
    h('div', { class: 'progress' }, bar),
    exercise,
    warning,
  );

  function nextItem() {
    if (queue.length === 0) return finish();
    const item = queue.shift();
    bar.style.width = `${(done / (done + queue.length + 1)) * 100}%`;
    counter.textContent = `${done + 1} / ${done + queue.length + 1}`;

    EXERCISES[item.type](exercise, item, async ({ correct, answer }) => {
      done++;
      if (!retried.has(item.id)) {
        if (correct) firstTryCorrect++;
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
    });
  }

  function finish() {
    const total = items.length;
    show(
      h(
        'div',
        { class: 'card center' },
        h('h1', {}, firstTryCorrect === total ? 'Отлично! 🌟' : 'Готово! 👍'),
        h('p', { class: 'score' }, `С первого раза правильно: ${firstTryCorrect} из ${total}`),
        warning,
        h('button', { class: 'big', onclick: showMenu }, 'В меню'),
      ),
    );
  }

  nextItem();
}

// ---------- Статистика (для мамы) ----------

async function showStats() {
  const back = h('button', { class: 'secondary', onclick: showMenu }, 'В меню');
  const body = h('div', { class: 'card' }, 'Загрузка…');
  show(h('div', { class: 'topbar' }, h('h1', {}, 'Статистика'), back), body);

  const items = allItems(state.sets);
  const rows = items
    .map((i) => ({ item: i, p: state.progress.get(i.id) }))
    .sort(
      (a, b) =>
        (b.p?.wrong_count ?? -1) - (a.p?.wrong_count ?? -1) || (a.p?.box ?? 0) - (b.p?.box ?? 0),
    );

  const table = h(
    'table',
    {},
    h('tr', {}, h('th', {}, 'Слово'), h('th', {}, 'Коробка'), h('th', {}, '✓'), h('th', {}, '✗'), h('th', {}, 'Повторить')),
    rows.map(({ item, p }) =>
      h(
        'tr',
        {},
        h('td', { class: 'he' }, item.parsed.plain),
        h('td', {}, p ? `${p.box} / 5` : 'новое'),
        h('td', {}, p?.correct_count ?? 0),
        h('td', {}, p?.wrong_count ?? 0),
        h('td', {}, p?.due_date ?? '—'),
      ),
    ),
  );

  let mistakes;
  try {
    const list = await loadRecentMistakes();
    mistakes = list.length
      ? h(
          'table',
          {},
          h('tr', {}, h('th', {}, 'Написала'), h('th', {}, 'Правильно'), h('th', {}, 'Когда')),
          list.map((m) =>
            h(
              'tr',
              {},
              h('td', { class: 'he wrong' }, m.answer),
              h('td', { class: 'he' }, m.expected),
              h('td', {}, new Date(m.created_at).toLocaleDateString('ru-RU')),
            ),
          ),
        )
      : h('p', { class: 'muted' }, 'Ошибок пока нет.');
  } catch (err) {
    mistakes = h('p', { class: 'error' }, 'Не удалось загрузить: ' + err.message);
  }

  body.replaceChildren(h('h2', {}, 'Слова'), table, h('h2', {}, 'Последние ошибки'), mistakes);
}

// ---------- Запуск ----------

async function start() {
  state.user = await getUser();
  if (!state.user) return showLogin();

  show(h('div', { class: 'card' }, 'Загрузка…'));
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
