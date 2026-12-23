// Разбор слова-шаблона для упражнения «выбери правильную букву».
//
//   "[ת]מיד"     — проверяется буква ת, варианты берутся из таблицы CONFUSABLE
//   "שול[ח]ן"    — то же для ח (варианты: ח, כ)
//   "[ת/ט/ד]מיד" — варианты заданы явно, первый — правильный
//   "ש[ו/-]מר"   — «-» (или пусто) означает «буквы здесь нет»

export const NO_LETTER = '-';

const FINAL_TO_BASE = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' };
const BASE_TO_FINAL = Object.fromEntries(
  Object.entries(FINAL_TO_BASE).map(([fin, base]) => [base, fin]),
);

// Буквы, которые звучат одинаково или похоже. Буква может входить в несколько групп.
const CONFUSABLE = [
  ['ת', 'ט'],
  ['כ', 'ק'],
  ['כ', 'ח'],
  ['א', 'ע', 'ה'],
  ['ס', 'ש'],
  ['ב', 'ו'],
];

const toBase = (ch) => FINAL_TO_BASE[ch] ?? ch;
const toFinal = (ch) => BASE_TO_FINAL[ch] ?? ch;

// Вид слова для поиска: без огласовок, конечные буквы как обычные.
export const searchKey = (text) =>
  [...text.trim().replace(/[\u0591-\u05C7]/g, '')].map(toBase).join('');

function autoOptions(base, isLast) {
  const set = new Set([base]);
  for (const group of CONFUSABLE) {
    if (group.includes(base)) group.forEach((l) => set.add(l));
  }
  if (set.size === 1) return null;
  return [...set].map((l) => (isLast ? toFinal(l) : l));
}

export function parseWord(pattern) {
  const tokens = [...pattern.matchAll(/\[([^\]]*)\]|([^[\]]+)/g)];
  if (tokens.map((t) => t[0]).join('') !== pattern) {
    throw new Error(`Неверные скобки в слове «${pattern}»`);
  }

  const parts = tokens.map((t, i) => {
    if (t[2] !== undefined) return { text: t[2] };

    const inner = t[1].trim();
    const isLast = i === tokens.length - 1;

    if (inner.includes('/')) {
      const options = inner.split('/').map((s) => s.trim() || NO_LETTER);
      return { blank: true, answer: options[0], options: [...new Set(options)] };
    }

    if ([...inner].length !== 1) {
      throw new Error(`В слове «${pattern}»: в [скобках] должна быть одна буква или варианты через /`);
    }
    const base = toBase(inner);
    const options = autoOptions(base, isLast);
    if (!options) {
      throw new Error(
        `В слове «${pattern}» для буквы ${inner} нет пары. Укажите варианты явно, например [${inner}/ת]`,
      );
    }
    return { blank: true, answer: isLast ? toFinal(base) : base, options };
  });

  if (!parts.some((p) => p.blank)) {
    throw new Error(`В слове «${pattern}» не отмечено ни одной буквы в [скобках]`);
  }

  const answers = parts.filter((p) => p.blank).map((p) => p.answer);
  return { plain: spell(parts, answers), parts };
}

// Собирает слово из частей, подставляя в пропуски выбранные буквы.
export function spell(parts, letters) {
  let i = 0;
  return parts
    .map((p) => {
      if (!p.blank) return p.text;
      const l = letters[i++];
      return l === NO_LETTER || l === undefined ? '' : l;
    })
    .join('');
}
