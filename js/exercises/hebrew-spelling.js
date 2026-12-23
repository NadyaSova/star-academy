// Упражнение: предложение на иврите, в слове пропущены буквы, нужно выбрать правильные.
// onAnswer(correct) — вызывается сразу после последней буквы, возвращает подпись под ответом или null;
// onDone({ correct, answer }) — после «Дальше». correct: все буквы выбраны верно с первого раза;
// answer — слово так, как его написал ученик.

import { NO_LETTER, spell } from '../hebrew.js';
import { shuffle } from '../srs.js';
import { h } from '../dom.js';

const PRAISES = [
  'Правильно!',
  'Молодец!',
  'Так держать!',
  'Отлично!',
  'Умница!',
  'Здорово!',
  'Супер!',
  'Верно!',
  'Точно!',
  'Прекрасно!',
  'Замечательно!',
  'Блестяще!',
];
let lastPraise = null;

// Случайная похвала, но не та же, что в прошлый раз.
function nextPraise() {
  const others = PRAISES.filter((p) => p !== lastPraise);
  lastPraise = others[Math.floor(Math.random() * others.length)];
  return lastPraise;
}

const label = (letter) => (letter === NO_LETTER ? 'без буквы' : letter);
const quoted = (letter) => h('bdi', letter === NO_LETTER ? {} : { class: 'he', lang: 'he' }, `«${label(letter)}»`);

// Приставка перед словом и знак препинания после него стоят на одной строке со словом.
function splitSentence(sentence) {
  const [before, after = ''] = sentence.split('{word}');
  const prefix = before.match(/\S*$/)[0];
  const suffix = after.match(/^\S*/)[0];
  return {
    before: before.slice(0, before.length - prefix.length).trim(),
    prefix,
    suffix,
    after: after.slice(suffix.length).trim(),
  };
}

export function renderHebrewSpelling(root, item, { onAnswer, onDone }) {
  const { parts, plain } = item.parsed;
  const { before, prefix, suffix, after } = splitSentence(item.sentence);

  const blanks = [];
  const letters = parts.map((p) => {
    if (!p.blank) return p.text;
    const el = h('span', { class: 'blank' });
    blanks.push({ part: p, el });
    return el;
  });

  // Ширина слова в долях размера шрифта: длинное слово становится мельче и остаётся на одной строке.
  const width = (prefix + plain + suffix).length * 0.62 + blanks.length * 0.6;
  const word = h('div', { class: 'word', style: `--word-width: ${width.toFixed(2)}` }, prefix, letters, suffix);

  const feedback = h('div', { class: 'feedback', 'aria-live': 'polite' });
  const options = h('div', { class: 'options' });
  const question = h('p', { class: 'question' }, 'Какая буква пропущена?');
  const next = h('button', { class: 'big' }, 'Дальше');
  const actions = h('div', { class: 'bottom' }, question, options);

  root.replaceChildren(
    h(
      'div',
      { class: 'sentence', lang: 'he' },
      before && h('div', {}, before),
      word,
      after && h('div', {}, after),
    ),
    feedback,
    actions,
  );

  const chosen = [];
  let allRight = true;

  function showBlank() {
    const current = blanks[chosen.length];
    blanks.forEach((b) => b.el.classList.toggle('active', b === current));
    const letterOptions = shuffle(current.part.options);
    options.classList.toggle('many', letterOptions.length > 2);
    options.replaceChildren(
      ...letterOptions.map((opt) =>
        h(
          'button',
          { class: opt === NO_LETTER ? 'no-letter' : 'he', lang: opt === NO_LETTER ? null : 'he', onclick: () => choose(opt) },
          label(opt),
        ),
      ),
    );
  }

  function choose(opt) {
    const b = blanks[chosen.length];
    const ok = opt === b.part.answer;
    chosen.push(opt);
    b.el.textContent = b.part.answer === NO_LETTER ? '' : b.part.answer;
    b.el.classList.remove('active');
    b.el.classList.add(ok ? 'ok' : 'fixed');
    if (b.part.answer === NO_LETTER) b.el.classList.add('empty');
    if (!ok) {
      allRight = false;
      feedback.append(h('p', { class: 'hint' }, 'Не ', quoted(opt), ', а ', quoted(b.part.answer)));
    }
    if (chosen.length < blanks.length) showBlank();
    else finish();
  }

  function finish() {
    const note = onAnswer(allRight);
    if (allRight) feedback.append(h('p', { class: 'praise' }, nextPraise()));
    if (note) feedback.append(h('p', { class: 'note' }, note));
    actions.replaceChildren(next);
    next.focus();
    next.addEventListener('click', () => onDone({ correct: allRight, answer: spell(parts, chosen) }), {
      once: true,
    });
  }

  showBlank();
}
