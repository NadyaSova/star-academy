// Созвездие занятия: каждое слово — звезда на контуре рисунка.
// Контур рисуется один раз, звёзды расставляются по нему под любое число слов.
//
// Новая фигура: outline — вершины контура по порядку (поле 300×252), order — номера вершин
// от самой важной (они получают звёзды первыми, когда слов мало), details — детали рисунка,
// которые появляются в собранном созвездии.

const FIGURES = [
  {
    name: 'кошка',
    outline: [
      [62, 22], [112, 66], [150, 60], [188, 66], [238, 22], [252, 96], [258, 150],
      [226, 200], [184, 226], [150, 232], [116, 226], [74, 200], [42, 150], [48, 96],
    ],
    order: [0, 4, 9, 6, 12, 2, 7, 11, 1, 3, 5, 13, 8, 10],
    details:
      '<path d="M98 132q12-14 24 0M178 132q12-14 24 0M142 164h16l-8 9zM150 173q-10 16-22 6M150 173q10 16 22 6"/>',
  },
  {
    name: 'рыба',
    outline: [
      [20, 126], [70, 80], [130, 60], [190, 84], [225, 112], [280, 66],
      [264, 126], [280, 186], [225, 140], [190, 170], [130, 192], [70, 172],
    ],
    order: [0, 5, 7, 2, 10, 6, 4, 8, 1, 11, 3, 9],
    details: '<circle cx="76" cy="118" r="4"/><path d="M112 96q22 30 0 60"/>',
  },
  {
    name: 'ракета',
    outline: [
      [150, 8], [180, 50], [194, 100], [194, 150], [236, 190], [236, 234], [194, 212], [170, 212],
      [150, 246], [130, 212], [106, 212], [64, 234], [64, 190], [106, 150], [106, 100], [120, 50],
    ],
    order: [0, 5, 11, 8, 3, 13, 4, 12, 1, 15, 6, 10, 2, 14, 7, 9],
    details: '<circle cx="150" cy="98" r="19"/>',
  },
];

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
// sparkle — показать вспышку у последней звезды.
export function drawConstellation(figure, total, results, { sparkle = false } = {}) {
  const { outline } = figure;
  const positions = starPositions(figure, total);
  const points = positions.map((pos) => pointAt(outline, pos));
  const complete = total > 0 && results.length >= total;
  const radius = total > 28 ? 7 : total > 15 ? 11 : 14;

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
    if (i >= results.length) svg += `<circle class="c-dot" cx="${x}" cy="${y}" r="4"/>`;
    else svg += `<polygon class="${results[i] ? 'c-star' : 'c-missed'}" points="${starPoints(x, y, radius)}"/>`;
  });
  if (sparkle && results.length) svg += burst(...points[results.length - 1]);

  const lit = results.filter(Boolean).length;
  const el = document.createElement('div');
  el.className = 'constellation';
  el.innerHTML = `<svg viewBox="0 0 300 252" role="img">${svg}</svg>`;
  el.firstChild.setAttribute(
    'aria-label',
    complete ? `Созвездие: ${figure.name}. Горит звёзд: ${lit} из ${total}` : `Горит звёзд: ${lit} из ${total}`,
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
