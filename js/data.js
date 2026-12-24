// Загрузка наборов заданий из Supabase (таблицы sets и items).
// Набор: { type, title }. Задание: items.data, для hebrew-spelling это { word, sentence, translation }.

import { supabase } from './db.js';
import { parseWord } from './hebrew.js';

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
  const { data, error } = await supabase
    .from('sets')
    .select('id, type, title, items(id, data)')
    .order('created_at', { ascending: false })
    .order('id', { referencedTable: 'items' });
  if (error) throw error;

  const sets = [];
  const errors = [];
  for (const set of data) {
    const items = [];
    for (const row of set.items) {
      try {
        items.push(prepareItem(set, row.data));
      } catch (e) {
        errors.push(`${set.title}: ${e.message}`);
      }
    }
    sets.push({ ...set, items });
  }
  return { sets, errors };
}

// Все задания из всех наборов без повторов (одно слово в двух наборах — одно задание).
export function allItems(sets) {
  const byId = new Map();
  for (const set of sets) for (const item of set.items) byId.set(item.id, item);
  return [...byId.values()];
}
