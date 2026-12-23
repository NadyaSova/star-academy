// Упражнение: предложение на иврите, в слове пропущены буквы, нужно выбрать правильные.
// onDone({ correct, answer }) — correct: все буквы выбраны верно с первого раза;
// answer — слово так, как его написал ученик.

import { NO_LETTER, spell } from '../hebrew.js';
import { shuffle } from '../srs.js';
import { h } from '../dom.js';

const label = (letter) => (letter === NO_LETTER ? 'без буквы' : letter);

export function renderHebrewSpelling(root, item, onDone) {
  const { parts, plain } = item.parsed;
  const [before, after = ''] = item.sentence.split('{word}');

  const blanks = [];
  const word = h(
    'span',
    { class: 'word' },
    parts.map((p) => {
      if (!p.blank) return p.text;
      const el = h('span', { class: 'blank' }, '?');
      blanks.push({ part: p, el });
      return el;
    }),
  );

  const options = h('div', { class: 'options' });
  const feedback = h('div', { class: 'feedback' });
  const next = h('button', { class: 'big hidden' }, 'Дальше →');

  root.replaceChildren(
    h('div', { class: 'card' }, h('div', { class: 'sentence' }, before, word, after), options, feedback, next),
  );

  const chosen = [];
  let allRight = true;

  function showBlank() {
    const current = blanks[chosen.length];
    blanks.forEach((b) => b.el.classList.toggle('active', b === current));
    options.replaceChildren(
      ...shuffle(current.part.options).map((opt) =>
        h('button', { class: opt === NO_LETTER ? 'no-letter' : '', onclick: () => choose(opt) }, label(opt)),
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
    if (!ok) {
      allRight = false;
      feedback.append(h('div', { class: 'hint' }, `Не «${label(opt)}», а «${label(b.part.answer)}»`));
    }
    if (chosen.length < blanks.length) showBlank();
    else finish();
  }

  function finish() {
    options.replaceChildren();
    feedback.append(
      allRight
        ? h('div', { class: 'praise' }, 'Правильно! 🎉')
        : h('div', {}, 'Правильно пишется: ', h('span', { class: 'correct-word' }, plain)),
    );
    next.classList.remove('hidden');
    next.focus();
    next.addEventListener('click', () => onDone({ correct: allRight, answer: spell(parts, chosen) }), {
      once: true,
    });
  }

  showBlank();
}
