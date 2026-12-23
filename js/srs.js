// Интервальное повторение по системе Лейтнера.
// Правильный ответ переносит слово в следующую коробку, ошибка — обратно в первую.
// Чем выше коробка, тем реже слово попадает в повторение.

export const MAX_BOX = 5;
// Через сколько дней повторять слово из коробки 1..5.
export const INTERVALS = [0, 1, 2, 4, 8, 16];

function fmt(d) {
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

export function today() {
  return fmt(new Date());
}

export function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return fmt(new Date(y, m - 1, d + n));
}

export function nextState(prev, correct, day = today()) {
  const box = correct ? Math.min((prev?.box ?? 1) + 1, MAX_BOX) : 1;
  return {
    box,
    due_date: addDays(day, INTERVALS[box]),
    correct_count: (prev?.correct_count ?? 0) + (correct ? 1 : 0),
    wrong_count: (prev?.wrong_count ?? 0) + (correct ? 0 : 1),
    last_seen: new Date().toISOString(),
  };
}

export function isDue(prev, day = today()) {
  return !prev || prev.due_date <= day;
}

export function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Набор на сегодня: сначала слова, которые пора повторить, потом немного новых.
export function pickSession(items, progress, { maxTotal = 20, maxNew = 8 } = {}, day = today()) {
  const review = items
    .filter((i) => progress.has(i.id) && progress.get(i.id).due_date <= day)
    .sort((a, b) => {
      const pa = progress.get(a.id);
      const pb = progress.get(b.id);
      return pa.due_date.localeCompare(pb.due_date) || pa.box - pb.box;
    });
  const fresh = shuffle(items.filter((i) => !progress.has(i.id)));
  const picked = review.slice(0, maxTotal);
  picked.push(...fresh.slice(0, Math.min(maxNew, maxTotal - picked.length)));
  return shuffle(picked);
}
