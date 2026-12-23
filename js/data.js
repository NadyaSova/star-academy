// Загрузка наборов заданий из папки data/.
// data/index.json — список файлов наборов. Каждый набор: { type, title, items: [...] }.

import { parseWord } from './hebrew.js';

async function fetchJson(path) {
  const res = await fetch(path, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`не удалось загрузить (${res.status})`);
  return res.json();
}

function prepareItem(set, raw) {
  if (set.type === 'hebrew-spelling') {
    const parsed = parseWord(raw.word);
    if (!raw.sentence?.includes('{word}')) {
      throw new Error(`в предложении для «${parsed.plain}» нет {word}`);
    }
    return { ...raw, type: set.type, parsed, id: raw.id ?? `he:${parsed.plain}` };
  }
  throw new Error(`неизвестный тип набора «${set.type}»`);
}

export async function loadSets() {
  const files = await fetchJson('data/index.json');
  const sets = [];
  const errors = [];

  for (const file of files) {
    let set;
    try {
      set = await fetchJson(`data/${file}`);
    } catch (e) {
      errors.push(`${file}: ${e.message}`);
      continue;
    }
    const items = [];
    for (const raw of set.items ?? []) {
      try {
        items.push(prepareItem(set, raw));
      } catch (e) {
        errors.push(`${file}: ${e.message}`);
      }
    }
    sets.push({ ...set, file, items });
  }
  return { sets, errors };
}

// Все задания из всех наборов без повторов (одно слово в двух наборах — одно задание).
export function allItems(sets) {
  const byId = new Map();
  for (const set of sets) for (const item of set.items) byId.set(item.id, item);
  return [...byId.values()];
}
