// Общая механика занятий: ход, звёзды, кошка, готовые типы заданий, отчёт приложению.
// Страница занятия подключает этот файл и вызывает Lesson.start({ tasks: [...] }). Формат заданий — в README.
// Страница работает в изолированной рамке: к базе доступа нет, результат уходит приложению через postMessage.
const Lesson = (() => {
const PRAISES = ['Правильно!', 'Молодец!', 'Отлично!', 'Здорово!', 'Точно!', 'Супер!'];

let TASKS = [];
let lessonRule = null; // справка для всего занятия: { title, html }
let N = 0;
let index, mistakes, final, startedAt;
let errors = []; // сколько ошибок сделано в каждом пройденном задании

const send = (type, data = {}) => window.parent.postMessage({ lesson: type, ...data }, '*');

// ---------- Помощники ----------
const $ = (s) => document.querySelector(s);
function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat().filter((c) => c != null));
  return el;
}
function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function starPath(cx, cy, r, inner = .5) {
  return 'M' + Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r * inner : r;
    return `${(cx + q * Math.cos(a)).toFixed(1)} ${(cy + q * Math.sin(a)).toFixed(1)}`;
  }).join('L') + 'Z';
}

// ---------- Кошка идёт по камням к дому и собирает звёзды ----------
// Картинка стоит лапами на точке (0, 0) и смотрит вправо.
const CAT = '<image href="lesson/cat.svg" x="-55" y="-90" width="115" height="92"/>';
const STEP = 112, stoneY = (i) => 168 - (i % 2) * 16;
const catX = (n) => 8 + n * STEP;
const catY = (n) => (n === 0 || n === N ? 186 : stoneY(n - 1));

// Чем больше ошибок в задании, тем меньше звезда: без ошибок, одна, две и больше.
const starSize = (errors) => [1, .68, .45][Math.min(errors, 2)];

function sceneSvg(fresh) {
  if (final) {
    const fit = Math.min(1, 13 / N);
    const stars = errors.map((_, i) => {
      const a = Math.PI * (1 + (i + .5) / N), x = 240 + 200 * Math.cos(a), y = 206 + 172 * Math.sin(a);
      const k = starSize(errors[i]) * fit;
      return `<path d="${starPath(x, y, 20 * k)}" stroke-linejoin="round" stroke-width="${4 * k}" fill="#ffc93c" stroke="#ffc93c"/>`;
    }).join('');
    return `<svg viewBox="0 0 480 262"><path d="M0 262V204Q120 168 240 190T480 184V262Z" fill="#6cc08b"/>${stars}<g transform="translate(224 224) scale(1.5)">${CAT}</g></svg>`;
  }
  const end = catX(N);
  // Пейзаж шире картинки: на невысоком экране она уменьшается и по бокам видно больше.
  let hills = '', stones = '';
  for (let x = -560; x < end + 900; x += 260) hills += `<ellipse cx="${x}" cy="200" rx="170" ry="${60 + (Math.abs(x) % 3) * 14}" fill="#93d6a6"/>`;
  for (let i = 0; i < N; i++) {
    const x = catX(i + 1), y = stoneY(i), answered = i < errors.length, k = answered ? starSize(errors[i]) : 1, color = answered ? '#ffc93c' : '#fff';
    const last = fresh && i === errors.length - 1;
    if (i < N - 1) stones += `<path d="M${x - 34} 196V${y + 12}Q${x - 34} ${y} ${x - 22} ${y}H${x + 22}Q${x + 34} ${y} ${x + 34} ${y + 12}V196Z" fill="#b08a63"/><path d="M${x - 37} ${y + 8}Q${x - 37} ${y - 3} ${x - 24} ${y - 3}H${x + 24}Q${x + 37} ${y - 3} ${x + 37} ${y + 8}Z" fill="#cfae83"/>`;
    stones += `<path class="${last ? 'pop' : ''}" d="${starPath(x, 52, 15 * k)}" stroke-linejoin="round" stroke-width="${4 * k}" fill="${color}" stroke="${color}"/>`;
  }
  const hx = end + 62;
  const house = `<rect x="${hx}" y="112" width="112" height="80" fill="#fff4dc"/><path d="M${hx - 16} 114L${hx + 56} 58L${hx + 128} 114Z" fill="#d8502f"/><path d="M${hx + 14} 192V152Q${hx + 30} 134 ${hx + 46} 152V192Z" fill="#8a5a3c"/><rect x="${hx + 66}" y="134" width="30" height="28" rx="3" fill="#8fd0dc"/>`;
  return `<svg viewBox="0 0 480 236" preserveAspectRatio="xMidYMax meet"><g class="world">${hills}<rect x="-700" y="184" width="${end + 1700}" height="60" fill="#6cc08b"/>${house}${stones}
    <g class="walker"><g class="jumper"><g transform="scale(.9)">${CAT}</g></g></g></g></svg>`;
}

// Ставит кошку на камень с номером n и сдвигает за ней пейзаж.
function place(n) {
  if (final) return;
  $('.walker').style.transform = `translate(${catX(n)}px, ${catY(n)}px)`;
  $('.world').style.transform = `translateX(${150 - catX(n)}px)`;
}

// fresh — ответ только что дан: кошка прыгает с прошлого камня на новый.
function drawScene(fresh = false) {
  const scene = $('.scene');
  scene.classList.toggle('playing', !final);
  scene.innerHTML = sceneSvg(fresh);
  if (fresh) {
    place(errors.length - 1);
    scene.getBoundingClientRect(); // начальное положение должно примениться до сдвига
    $('.jumper').classList.add('hop');
  }
  place(errors.length);
}

// ---------- Ход занятия ----------
function start({ tasks, rule = null }) {
  lessonRule = rule;
  TASKS = tasks;
  N = tasks.length;
  document.body.replaceChildren(h('main', { id: 'lesson' }, h('div', { class: 'scene', 'aria-hidden': 'true' }), h('section', { class: 'task' })));
  restart();
}

function restart() {
  index = 0;
  errors = [];
  mistakes = [];
  final = false;
  startedAt = new Date().toISOString();
  drawScene();
  showTask();
}

// ---------- Справка по лампочке ----------
const BULB = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.500a6.500 6.500 0 0 0-3.800 11.800c.6.500.8 1 .8 1.700h6c0-.7.200-1.200.8-1.700A6.500 6.500 0 0 0 12 2.500Z" fill="#ffc93c" stroke="#5b4300" stroke-width="1.600" stroke-linejoin="round"/><path d="M9.500 18.500h5M10.500 21h3" stroke="#5b4300" stroke-width="1.800" stroke-linecap="round"/></svg>';

// Курсор сразу в пропуске, чтобы печатать без лишнего нажатия.
const focusInput = () => $('.type-in:enabled')?.focus({ preventScroll: true });
// Внутри приложения браузер разрешает поставить курсор, только когда само приложение передало фокус занятию.
addEventListener('focus', () => { if (document.activeElement === document.body) focusInput(); });

function openRule({ title, html }) {
  const body = h('div', { lang: 'en' });
  body.innerHTML = html;
  const dialog = h('dialog', { class: 'rule', 'aria-label': title }, h('h2', {}, title), body,
    h('button', { class: 'big', type: 'button', onclick: close }, 'Понятно'));
  // Курсор возвращаем прямо в обработчике нажатия: иначе на телефоне не откроется клавиатура.
  function close() {
    dialog.close();
    focusInput();
  }
  dialog.addEventListener('close', () => { dialog.remove(); focusInput(); });
  dialog.addEventListener('click', (e) => { if (e.target === dialog) close(); });
  document.body.append(dialog);
  dialog.showModal();
}

// Справка задания: своя, общая для занятия или никакой (rule: false).
const ruleOf = (task) => task.rule ?? lessonRule;

// Строка «что сделать»; если есть справка, справа от неё лампочка.
function askRow(task, ...text) {
  const ask = h('p', { class: 'ask' }, ...text);
  const rule = ruleOf(task);
  if (!rule) return ask;
  const button = h('button', { class: 'rule-button', type: 'button', 'aria-label': 'Подсказка', title: 'Подсказка', onclick: () => openRule(rule) });
  button.innerHTML = BULB;
  return h('div', { class: 'ask-row' }, ask, button);
}

// Перевод. С ruAfter: true он появляется только после ответа.
const translation = (task) => h('p', { class: 'translation', hidden: task.ruAfter }, task.ru ?? '');

function sentence(text, gap) {
  const [before, after] = text.split('___');
  return h('p', { class: 'sentence', lang: 'en' }, before, gap, after);
}

function showTask() {
  const task = TASKS[index];
  send('progress', { text: `${index + 1} из ${N}` });
  const say = h('div', { class: 'say', 'aria-live': 'polite' });
  const foot = h('div', { class: 'foot' });
  const root = $('.task');

  // Ответ принят: рисуем звезду, объяснение и кнопку «Дальше».
  // count — сколько было ошибок; wrote — что написано при первой ошибке; fixed — потом исправлено.
  function done({ count = 0, wrote = '', right = '', fixed = false }) {
    errors.push(count);
    if (count) mistakes.push({ task: index + 1, count, wrote, right });
    say.className = 'say ' + (count ? 'bad' : 'good');
    say.replaceChildren(h('b', {}, count ? (fixed ? 'Теперь верно!' : 'Запомни') : PRAISES[index % PRAISES.length]), ...(count && task.why ? [task.why] : []));
    const hidden = root.querySelector('.translation[hidden]');
    if (hidden) hidden.hidden = false;
    const next = h('button', { class: 'big', type: 'button', onclick: () => { index++; index < N ? showTask() : finish(); } }, 'Дальше');
    foot.replaceChildren(next);
    drawScene(true);
    next.focus({ preventScroll: true });
  }

  root.className = 'task';
  const render = task.render ?? { choose, input: typeWord }[task.type] ?? assemble;
  render(task, { root, say, foot, done });
  window.scrollTo(0, 0);
  focusInput();
}

function choose(task, { root, say, foot, done }) {
  const gap = h('span', { class: 'gap' });
  const pick = (option) => {
    const ok = option === task.answer;
    gap.textContent = task.answer;
    gap.classList.add(ok ? 'ok' : 'bad');
    done(ok ? {} : { count: 1, wrote: option, right: task.answer });
  };
  foot.append(h('div', { class: 'choices' }, shuffle(task.options).map((o) => h('button', { class: 'tile', type: 'button', lang: 'en', onclick: () => pick(o) }, o))));
  root.replaceChildren(askRow(task, task.ask ?? 'Выбери слово'), sentence(task.text, gap), translation(task), say, foot);
}

// Для сравнения: без учёта регистра и лишних пробелов, любой апостроф как прямой.
const clean = (text) => text.trim().toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ');

// Слово печатается прямо в пропуске. Первая неудача — можно исправить, вторая — правильный ответ.
function typeWord(task, { root, say, foot, done }) {
  let firstTry = null;
  const input = h('input', {
    class: 'type-in', type: 'text', lang: 'en', 'aria-label': 'Пропущенное слово', enterkeyhint: 'done',
    autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', // клавиатура не должна подсказывать ответ
  });
  const check = h('button', { class: 'big', type: 'button', disabled: true, onclick: verify }, 'Проверить');
  input.addEventListener('input', () => {
    check.disabled = !input.value.trim();
    input.classList.remove('bad');
    say.className = 'say';
    say.replaceChildren();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing || !input.value.trim()) return;
    e.preventDefault();
    verify();
  });

  function verify() {
    const match = [task.answer, ...(task.also ?? [])].find((answer) => clean(answer) === clean(input.value));
    const ok = match !== undefined;
    if (!ok && firstTry === null) {
      firstTry = input.value.trim();
      input.classList.add('bad');
      say.className = 'say bad';
      say.replaceChildren(ruleOf(task) ? 'Пока неверно. Исправь слово или нажми на лампочку.' : 'Пока неверно. Исправь слово.');
      input.focus();
      return;
    }
    input.value = match ?? task.answer; // заодно ставит заглавную букву, если она нужна
    input.disabled = true;
    input.classList.remove('bad');
    input.classList.add(ok ? 'ok' : 'bad');
    const count = (firstTry === null ? 0 : 1) + (ok ? 0 : 1);
    // В списке ошибок одно слово непонятно, поэтому правильный ответ — целым предложением.
    done(count ? { count, wrote: firstTry, right: task.text.replace('___', () => task.answer), fixed: ok } : {});
  }

  foot.append(check);
  root.classList.add('typing');
  root.replaceChildren(askRow(task, task.ask ?? 'Впиши слово'), sentence(task.text, input), translation(task), say, foot);
}

// Слово из букв или предложение из слов. Первая неудача — подсказка, вторая — правильный ответ.
function assemble(task, { root, say, foot, done }) {
  const spell = task.type === 'spell';
  const target = spell ? [...task.answer] : task.answer.split(' ');
  const tiles = shuffle([...target, ...(task.extra ?? [])]);
  const kind = 'tile' + (spell ? ' letter' : '');
  let placed = [], firstTry = null, closed = false;

  const gap = h('span', { class: 'gap' });
  const line = h('div', { class: 'line' + (spell ? '' : ' words'), lang: 'en' });
  const tray = h('div', { class: 'tray', lang: 'en' });
  const check = h('button', { class: 'big', type: 'button', onclick: verify }, 'Проверить');
  const buttons = tiles.map((t, i) => h('button', { class: kind, type: 'button', onclick: () => {
    if (spell && placed.length === target.length) return;
    placed.push(i); clear(); draw();
  } }, t));
  tray.append(...buttons);

  const written = () => placed.map((i) => tiles[i]);
  const clear = () => { say.className = 'say'; say.replaceChildren(); };

  function draw(bad = []) {
    buttons.forEach((b, i) => { b.classList.toggle('used', placed.includes(i)); b.disabled = placed.includes(i); });
    line.replaceChildren(...placed.map((t, pos) => h('button', {
      class: kind + (bad.includes(pos) ? ' wrong' : ''), type: 'button', disabled: closed, 'aria-label': `Убрать ${tiles[t]}`,
      onclick: () => { placed.splice(pos, 1); clear(); draw(); },
    }, tiles[t])));
    if (spell) for (let i = placed.length; i < target.length; i++) line.append(h('span', { class: 'slot' }));
    else if (placed.length) line.append(h('span', { class: 'end' }, task.end ?? ''));
    check.disabled = spell ? placed.length < target.length : placed.length === 0;
  }

  function verify() {
    const now = written(), sep = spell ? '' : ' ';
    const ok = [task.answer, ...(task.also ?? [])].includes(now.join(sep));
    if (!ok && firstTry === null) {
      firstTry = now.join(sep);
      const bad = now.map((t, i) => (t === target[i] ? -1 : i)).filter((i) => i >= 0);
      draw(spell ? bad : bad.slice(0, 1));
      say.className = 'say bad';
      say.replaceChildren(bad.length ? (spell ? 'Отмеченные буквы не на месте. Нажми на букву, чтобы убрать её.' : 'Проверь отмеченное слово. Нажми на него, чтобы убрать.') : 'Пока верно, но не хватает слов.');
      return;
    }
    closed = true;
    if (!ok) {
      const free = new Set(tiles.keys());
      placed = target.map((t) => { const i = [...free].find((k) => tiles[k] === t); free.delete(i); return i; });
    }
    draw();
    if (spell) { gap.textContent = task.answer; gap.classList.add(ok ? 'ok' : 'bad'); }
    const count = (firstTry === null ? 0 : 1) + (ok ? 0 : 1);
    const end = task.end ?? '';
    done(count ? { count, wrote: firstTry + end, right: task.answer + end, fixed: ok } : {});
  }

  foot.append(tray, check);
  root.replaceChildren(...(spell
    ? [askRow(task, task.ask ?? 'Собери слово', task.hint ? ': ' : null, task.hint ? h('b', { lang: 'en' }, task.hint) : null), task.text ? sentence(task.text, gap) : null, translation(task)].filter(Boolean)
    : [askRow(task, task.ask ?? 'Собери предложение'), h('p', { class: 'sentence' }, task.ru)]), line, say, foot);
  draw();
}

// Правильный ответ в списке ошибок: предложение целиком, нужное слово выделено.
function rightAnswer({ task, right }) {
  const { text, answer } = TASKS[task - 1];
  if (!text?.includes('___') || !answer) return h('p', {}, right);
  const [before, after] = text.split('___');
  return h('p', {}, before, h('b', {}, answer), after);
}

function finish() {
  final = true;
  const right = errors.filter((n) => n === 0).length;
  send('progress', { text: '' });
  send('finish', { startedAt, total: N, correct: right, mistakes: errors.reduce((sum, n) => sum + n, 0), details: mistakes });
  drawScene();
  $('.task').className = 'task final';
  $('.task').replaceChildren(...[
    h('h1', {}, right === N ? 'Отлично!' : 'Готово!'),
    h('p', { class: 'score' }, `${right} из ${N} с первого раза`),
    mistakes.length ? h('h2', {}, 'Стоит повторить') : null,
    mistakes.length ? h('ul', { lang: 'en' }, mistakes.map((m) => h('li', {}, h('s', {}, m.wrote), rightAnswer(m)))) : null,
    h('div', { class: 'foot' }, h('button', { class: 'big', type: 'button', onclick: restart }, 'Пройти ещё раз'),
      window.parent !== window ? h('button', { class: 'big second', type: 'button', onclick: () => send('exit') }, 'К занятиям') : null),
  ].filter(Boolean));
  window.scrollTo(0, 0);
}

window.addEventListener('error', (e) => {
  document.body.replaceChildren(h('p', { class: 'say bad' }, h('b', {}, 'Занятие сломалось'), e.message));
});

return { start, h, shuffle };
})();
