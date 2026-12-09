// The KPI section on the website: draws the figures from kpis.js for the chosen period. The period switch is a
// radio group (arrow keys, Home and End move the choice), numbers count up when the section first scrolls in and
// when the period changes, unless reduced motion is asked for. The trend is inline SVG, redrawn at the width it
// is shown at so its labels stay readable on a phone.

import { sampleRecords, snapshot } from './kpis.js';

const SVG = 'http://www.w3.org/2000/svg';
const grouped = new Intl.NumberFormat('en-IN');
const oneDecimal = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const dayShort = new Intl.DateTimeFormat('en-IN', { weekday: 'short' });
const dayMonth = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });
const dayLong = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });

const hourText = (h) => `${h % 12 || 12} ${h < 12 ? 'am' : 'pm'}`;
const bucketText = (b) => (b.hour != null ? `${hourText(b.hour)} to ${hourText(b.hour + 1)}` : dayLong.format(b.date));

/** How each figure is written: the number, and the unit after it. */
const FORMATS = {
  deliveries: { text: (x) => grouped.format(Math.round(x)), unit: '', decimals: 0 },
  onTimeRate: { text: (x) => oneDecimal.format(x), unit: '%', decimals: 1 },
  avgMinutes: { text: (x) => grouped.format(Math.round(x)), unit: ' min', decimals: 0 },
  utilisation: { text: (x) => oneDecimal.format(x), unit: '%', decimals: 1 },
};

function changeText(c, against) {
  if (c.value == null) return `No figure ${against}`;
  if (c.value === 0) return `No change ${against}`;
  const sign = c.value > 0 ? '+' : '−';
  const n = Math.abs(c.value);
  const amount = c.unit === 'min' ? `${grouped.format(n)} min` : c.unit === 'pts' ? `${oneDecimal.format(n)} pts` : `${oneDecimal.format(n)}%`;
  return `${sign}${amount} ${against}`;
}

export function mountKpis(section, { reducedMotion = false } = {}) {
  const records = sampleRecords();
  const $ = (sel) => section.querySelector(sel);
  const radios = [...section.querySelectorAll('[data-period]')];
  const shown = {};
  let current = null;
  let seen = reducedMotion || !('IntersectionObserver' in window);

  // ---------- numbers ----------

  function setNumber(key, value, animate) {
    const out = section.querySelector(`[data-kpi="${key}"]`);
    const f = FORMATS[key];
    const visible = out.querySelector('[data-count]');
    out.querySelector('[data-sr]').textContent = value == null ? 'No figure' : `${f.text(value)}${f.unit}`;
    out.querySelector('[data-unit]').textContent = f.unit.trim();
    const from = shown[key] ?? 0;
    shown[key] = value;
    if (value == null) {
      visible.textContent = '–';
      return;
    }
    if (!animate || from === value) {
      visible.textContent = f.text(value);
      return;
    }
    const start = performance.now();
    const length = 700;
    const step = (now) => {
      if (shown[key] !== value) return; // a newer value took over
      const t = Math.min(1, (now - start) / length);
      const eased = 1 - (1 - t) ** 3;
      const x = from + (value - from) * eased;
      visible.textContent = f.text(t < 1 ? Number(x.toFixed(f.decimals)) : value);
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  // ---------- trend ----------

  const svg = $('[data-kpi-trend]');
  const table = $('[data-kpi-table]');

  function el(tag, attrs, parent) {
    const node = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    parent?.append(node);
    return node;
  }

  function drawTrend(s) {
    const box = svg.getBoundingClientRect();
    const width = Math.max(240, Math.round(box.width) || 600);
    const height = Math.min(360, Math.max(220, Math.round(box.height) || 220));
    const pad = { top: 16, right: 12, bottom: 28, left: 40 };
    const points = s.trend.filter((b) => b.rate != null);
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.replaceChildren();
    el('title', { id: 'kpi-trend-title' }, svg).textContent = `On-time rate, ${s.trendBy === 'hour' ? 'hour by hour' : 'day by day'}`;
    if (!points.length) return;

    // The scale runs from a round number below the lowest point to 100%, in steps of 5.
    const low = Math.min(90, Math.floor((Math.min(...points.map((p) => p.rate)) - 1) / 5) * 5);
    const y = (rate) => pad.top + ((100 - rate) / (100 - low)) * (height - pad.top - pad.bottom);
    const span = Math.max(1, s.trend.length - 1);
    const x = (i) => pad.left + (i / span) * (width - pad.left - pad.right);

    const grid = el('g', { class: 'trend__grid' }, svg);
    for (let r = low; r <= 100; r += 5) {
      el('line', { x1: pad.left, x2: width - pad.right, y1: y(r), y2: y(r) }, grid);
      el('text', { x: pad.left - 8, y: y(r), 'text-anchor': 'end', 'dominant-baseline': 'middle' }, grid).textContent = `${r}%`;
    }

    // Labels along the bottom: every hour or every day while they fit, otherwise every few.
    const every = Math.ceil(s.trend.length / Math.max(2, Math.floor((width - pad.left - pad.right) / 56)));
    const axis = el('g', { class: 'trend__axis' }, svg);
    s.trend.forEach((b, i) => {
      if ((s.trend.length - 1 - i) % every) return;
      const label = b.hour != null ? hourText(b.hour) : s.trend.length <= 7 ? dayShort.format(b.date) : dayMonth.format(b.date);
      el('text', { x: x(i), y: height - 8, 'text-anchor': i === 0 ? 'start' : i === s.trend.length - 1 ? 'end' : 'middle' }, axis).textContent = label;
    });

    // The period's own rate, the same figure as the headline, as a dashed line to read each point against.
    const avg = s.now.onTimeRate;
    el('line', { class: 'trend__avg', x1: pad.left, x2: width - pad.right, y1: y(avg), y2: y(avg) }, svg);

    const coords = s.trend.map((b, i) => (b.rate == null ? null : [x(i), y(b.rate)])).filter(Boolean);
    const line = coords.map(([a, b], i) => `${i ? 'L' : 'M'}${a.toFixed(1)} ${b.toFixed(1)}`).join(' ');
    const base = height - pad.bottom;
    el('path', { class: 'trend__area', d: `${line} L${coords.at(-1)[0].toFixed(1)} ${base} L${coords[0][0].toFixed(1)} ${base} Z` }, svg);
    el('path', { class: 'trend__line', d: line }, svg);

    const dots = el('g', { class: 'trend__dots' }, svg);
    s.trend.forEach((b, i) => {
      if (b.rate == null) return;
      const dot = el('circle', { cx: x(i), cy: y(b.rate), r: i === s.trend.length - 1 ? 4.5 : s.trend.length > 12 ? 2.5 : 3.5 }, dots);
      if (b.rate < avg - 3) dot.classList.add('is-low');
      el('title', {}, dot).textContent = `${bucketText(b)}: ${oneDecimal.format(b.rate)}% on time, ${grouped.format(b.deliveries)} deliveries`;
    });
  }

  function fillTable(s) {
    const body = table.querySelector('tbody');
    body.replaceChildren(
      ...s.trend.map((b) => {
        const row = document.createElement('tr');
        for (const text of [bucketText(b), b.rate == null ? 'No deliveries' : `${oneDecimal.format(b.rate)}%`, grouped.format(b.deliveries)]) {
          const cell = document.createElement(row.children.length ? 'td' : 'th');
          if (!row.children.length) cell.scope = 'row';
          cell.textContent = text;
          row.append(cell);
        }
        return row;
      }),
    );
  }

  function trendSummary(s) {
    const rated = s.trend.filter((b) => b.rate != null);
    if (!rated.length) return 'No deliveries yet.';
    const lowest = rated.reduce((a, b) => (b.rate < a.rate ? b : a));
    const highest = rated.reduce((a, b) => (b.rate > a.rate ? b : a));
    return `${oneDecimal.format(s.now.onTimeRate)}% on time overall. Lowest ${oneDecimal.format(lowest.rate)}% (${bucketText(lowest)}), highest ${oneDecimal.format(highest.rate)}% (${bucketText(highest)}).`;
  }

  // ---------- fleet ----------

  function drawFleet(s) {
    for (const v of s.fleet) {
      const row = section.querySelector(`[data-fleet="${v.id}"]`);
      row.style.setProperty('--share', `${v.utilisation ?? 0}%`);
      row.querySelector('[data-fleet-value]').textContent = v.utilisation == null ? '–' : `${oneDecimal.format(v.utilisation)}%`;
      row.querySelector('[data-fleet-meta]').textContent = `${grouped.format(v.deliveries)} trips · ${v.vehicles} vehicles`;
    }
  }

  // ---------- period ----------

  function show(period, { animate = true } = {}) {
    current = snapshot(records, period);
    for (const r of radios) {
      const on = r.dataset.period === period;
      r.setAttribute('aria-checked', on);
      r.tabIndex = on ? 0 : -1;
    }
    $('[data-kpi-range]').textContent = `${current.range}, ${current.against}`;
    for (const key of Object.keys(FORMATS)) {
      setNumber(key, current.now[key], animate && seen);
      const c = current.change[key];
      const out = section.querySelector(`[data-kpi-change="${key}"]`);
      out.dataset.better = c.better;
      out.dataset.dir = c.value > 0 ? 'up' : c.value < 0 ? 'down' : 'flat';
      out.textContent = changeText(c, current.against);
    }
    $('[data-kpi-trend-note]').textContent = current.trendBy === 'hour' ? 'Hour by hour, today so far' : `Day by day, ${current.label.toLowerCase()}`;
    $('[data-kpi-summary]').textContent = trendSummary(current);
    drawTrend(current);
    fillTable(current);
    drawFleet(current);
  }

  const pick = (radio) => {
    if (radio.dataset.period !== current?.period) show(radio.dataset.period);
  };
  section.querySelector('[data-periods]').addEventListener('click', (e) => {
    const r = e.target.closest('[data-period]');
    if (r) pick(r);
  });
  section.querySelector('[data-periods]').addEventListener('keydown', (e) => {
    const i = radios.indexOf(document.activeElement);
    if (i < 0) return;
    const next = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: radios.length - 1 }[e.key];
    if (next == null) return;
    e.preventDefault();
    const r = radios[(next + radios.length) % radios.length];
    r.focus();
    pick(r);
  });

  // First draw: the real figures straight away (they are what screen readers read), then, the first time the
  // section scrolls into view, the visible numbers count up to them from zero.
  show('week', { animate: false });
  if (!seen) {
    for (const key of Object.keys(FORMATS)) {
      shown[key] = 0;
      section.querySelector(`[data-kpi="${key}"] [data-count]`).textContent = FORMATS[key].text(0);
    }
    const io = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      io.disconnect();
      seen = true;
      for (const key of Object.keys(FORMATS)) setNumber(key, current.now[key], true);
    }, { threshold: 0.25 });
    io.observe(section.querySelector('[data-kpi-grid]'));
  }

  // Redraw the trend at its new size when the layout changes (phone turned, window resized).
  let lastSize = '';
  new ResizeObserver(([entry]) => {
    const size = `${Math.round(entry.contentRect.width)}x${Math.round(entry.contentRect.height)}`;
    if (entry.contentRect.width && size !== lastSize) {
      lastSize = size;
      drawTrend(current);
    }
  }).observe(svg);
}
