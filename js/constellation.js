// Созвездие занятия: каждое слово — звезда на контуре рисунка.
// Контур рисуется один раз, звёзды расставляются по нему под любое число слов.
//
// Новая фигура: outline — вершины контура по порядку (поле 300×252), order — номера вершин
// от самой важной (они получают звёзды первыми, когда слов мало), details — детали рисунка,
// которые появляются в собранном созвездии, center и size — место и размер числа внутри контура.

const FIGURES = [
  {
    name: 'кошка',
    outline: [
      [62, 22], [112, 66], [150, 60], [188, 66], [238, 22], [252, 96], [258, 150],
      [226, 200], [184, 226], [150, 232], [116, 226], [74, 200], [42, 150], [48, 96],
    ],
    order: [0, 4, 9, 6, 12, 2, 7, 11, 1, 3, 5, 13, 8, 10],
    center: [150, 146],
    size: 96,
    details:
      '<path d="M98 132q12-14 24 0M178 132q12-14 24 0M142 164h16l-8 9zM150 173q-10 16-22 6M150 173q10 16 22 6"/>',
  },
  {
    name: 'рыба',
    outline: [
      [12, 126], [60, 66], [130, 40], [200, 66], [238, 108], [290, 58],
      [274, 126], [290, 194], [238, 144], [200, 186], [130, 212], [60, 186],
    ],
    order: [0, 5, 7, 2, 10, 6, 4, 8, 1, 11, 3, 9],
    center: [132, 126],
    size: 96,
    details: '<circle cx="66" cy="112" r="4"/><path d="M106 92q24 34 0 68"/>',
  },
  {
    name: 'ракета',
    outline: [
      [150, 0], [196, 46], [212, 100], [212, 160], [258, 200], [258, 242], [212, 222], [180, 222],
      [150, 252], [120, 222], [88, 222], [42, 242], [42, 200], [88, 160], [88, 100], [104, 46],
    ],
    order: [0, 5, 11, 8, 3, 13, 4, 12, 1, 15, 6, 10, 2, 14, 7, 9],
    center: [150, 134],
    size: 80,
    details: '<circle cx="150" cy="98" r="19"/>',
  },
];

// Фигура дня: одна на весь день, назавтра другая.
export function dayFigure(date = new Date()) {
  const day = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
  return FIGURES[day % FIGURES.length];
}

export function randomFigure() {
  return FIGURES[Math.floor(Math.random() * FIGURES.length)];
}

// Места звёзд на контуре: 2.5 — середина отрезка между вершинами 2 и 3.
function starPositions({ outline, order }, count) {
  if (count <= outline.length) return order.slice(0, count).sort((a, b) => a - b);

  const lengths = outline.map(([x, y], i) => {
    const [nx, ny] = outline[(i + 1) % outline.length];
    return Math.hypot(nx - x, ny - y);
  });
  const splits = outline.map(() => 1);
  for (let extra = count - outline.length; extra > 0; extra--) {
    let longest = 0;
    lengths.forEach((len, i) => {
      if (len / splits[i] > lengths[longest] / splits[longest]) longest = i;
    });
    splits[longest]++;
  }
  return splits.flatMap((n, i) => Array.from({ length: n }, (_, k) => i + k / n));
}

function pointAt(outline, pos) {
  const i = Math.floor(pos);
  const [x, y] = outline[i];
  const [nx, ny] = outline[(i + 1) % outline.length];
  return [x + (nx - x) * (pos - i), y + (ny - y) * (pos - i)];
}

export function starPoints(x, y, r) {
  const k = r * 0.36;
  return [
    [x, y - r], [x + k, y - k], [x + r, y], [x + k, y + k],
    [x, y + r], [x - k, y + k], [x - r, y], [x - k, y - k],
  ]
    .map(([px, py]) => `${px.toFixed(1)},${py.toFixed(1)}`)
    .join(' ');
}

const line = (points, closed) =>
  `<${closed ? 'polygon' : 'polyline'} class="c-line" points="${points.map((p) => p.join(',')).join(' ')}"/>`;

function burst(x, y) {
  const rays = Array.from({ length: 8 }, (_, i) => {
    const a = Math.PI / 8 + (i * Math.PI) / 4;
    const at = (r) => [x + r * Math.cos(a), y + r * Math.sin(a)].map((v) => v.toFixed(1));
    const [x1, y1] = at(21);
    const [x2, y2] = at(31);
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
  });
  return `<g class="c-burst">${rays.join('')}</g>`;
}

// results — ответы по порядку звёзд: true — звезда горит, false — только контур.
// Пока ответов меньше, чем слов, остальные места показаны точками.
// sparkle — показать вспышку у последней звезды, number — число внутри контура.
export function drawConstellation(figure, total, results, { sparkle = false, number = null } = {}) {
  const { outline } = figure;
  const positions = starPositions(figure, total);
  const points = positions.map((pos) => pointAt(outline, pos));
  const complete = total > 0 && results.length >= total;
  const radius = total > 28 ? Math.max(4, 300 / total) : total > 15 ? 11 : 14;
  const dot = Math.min(4, radius / 2);

  let svg = '';
  if (complete) {
    svg += line(outline, true) + `<g class="c-details">${figure.details}</g>`;
  } else if (results.length > 1) {
    const from = positions[0];
    const to = positions[results.length - 1];
    const corners = outline.filter((_, i) => i > from && i < to);
    svg += line([points[0], ...corners, points[results.length - 1]], false);
  }
  points.forEach(([x, y], i) => {
    if (i >= results.length) svg += `<circle class="c-dot" cx="${x}" cy="${y}" r="${dot}"/>`;
    else svg += `<polygon class="${results[i] ? 'c-star' : 'c-missed'}" points="${starPoints(x, y, radius)}"/>`;
  });
  if (sparkle && results.length) svg += burst(...points[results.length - 1]);

  if (number !== null) {
    const [x, y] = figure.center;
    const size = number > 99 ? figure.size * 0.68 : figure.size;
    svg += `<text class="c-number" x="${x}" y="${y + size * 0.35}" font-size="${size}">${number}</text>`;
  }

  const lit = results.filter(Boolean).length;
  const el = document.createElement('div');
  el.className = 'constellation';
  el.innerHTML = `<svg viewBox="0 0 300 252" role="img">${svg}</svg>`;
  el.firstChild.setAttribute(
    'aria-label',
    (number === null ? '' : `Осталось слов: ${number}. `) +
      (complete ? `Созвездие: ${figure.name}. Горит звёзд: ${lit} из ${total}` : `Горит звёзд: ${lit} из ${total}`),
  );
  return el;
}

// Яркость слова в статистике: номер коробки от 1 до max.
export function drawBrightness(box, max) {
  const el = document.createElement('div');
  el.className = 'brightness';
  const stars = Array.from({ length: max }, (_, i) => {
    const x = 10 + i * 18.5;
    return i < box
      ? `<polygon class="c-star" points="${starPoints(x, 10, 9)}"/>`
      : `<circle class="c-dot" cx="${x}" cy="10" r="3"/>`;
  });
  el.innerHTML = `<svg viewBox="0 0 ${max * 18.5 + 2} 20" role="img" aria-label="Коробка ${box} из ${max}">${stars.join('')}</svg>`;
  return el;
}

// Планета набора: чем больше слов, тем крупнее.
const PLANET_COLORS = ['#8fd3ff', '#ffb199', '#b9a5ff'];

export function drawPlanet(index, words) {
  const el = document.createElement('div');
  el.className = 'planet';
  const ring = index % 3 === 2;
  const r = Math.min(ring ? 22 : 30, 14 + words);
  el.innerHTML =
    `<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="${r}" fill="${PLANET_COLORS[index % 3]}"/>` +
    (ring ? '<ellipse cx="32" cy="32" rx="30" ry="8" transform="rotate(-18 32 32)"/>' : '') +
    '</svg>';
  return el;
}
