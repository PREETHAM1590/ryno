import '@fontsource-variable/sora';
import '@fontsource-variable/inter';
import './styles.css';
import { FLEET, PERIODS, KPI, BUCKETS, STRIP } from './data.js';

const $ = (sel) => document.querySelector(sel);
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const fmt = new Intl.NumberFormat('en-US');
const rupees = (n) => `₹${fmt.format(Math.round(n / 10) * 10)}`;

let scene = null;

/* ---------- 3D scene ---------- */

async function startScene() {
  const canvas = $('#scene');
  const loader = $('#loader');
  const done = () => loader.classList.add('is-hidden');
  canvas.addEventListener('scene-ready', done, { once: true });
  try {
    // The liveries are drawn to canvas textures, so the brand font has to be ready first.
    await Promise.race([
      document.fonts.load('800 64px "Sora Variable"'),
      new Promise((r) => setTimeout(r, 1500)),
    ]);
    const { initScene } = await import('./scene/index.js');
    scene = initScene(canvas, { reducedMotion });
    scene.selectVehicle(activeVehicle);
  } catch (err) {
    console.warn('3D scene unavailable, showing the static background instead.', err);
    document.body.classList.add('no-webgl');
    done();
  }
}

/* ---------- Navigation ---------- */

const nav = $('#nav');
const onScroll = () => nav.classList.toggle('is-stuck', window.scrollY > 24);
window.addEventListener('scroll', onScroll, { passive: true });
onScroll();

const revealer = new IntersectionObserver(
  (entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      e.target.classList.add('is-in');
      revealer.unobserve(e.target);
    }
  },
  { threshold: 0.15 },
);
document.querySelectorAll('.reveal').forEach((el, i) => {
  el.style.setProperty('--delay', `${(i % 4) * 70}ms`);
  revealer.observe(el);
});

/* ---------- Fleet ---------- */

let activeVehicle = 'truck';
const tabs = $('#fleet-tabs');

function renderVehicle(id) {
  const v = FLEET.find((f) => f.id === id);
  activeVehicle = id;
  $('#fleet-class').textContent = v.klass;
  $('#fleet-name').textContent = v.name;
  $('#fleet-price').textContent = rupees(v.base);
  $('#fleet-blurb').textContent = v.blurb;
  $('#fleet-payload').textContent = v.payload;
  $('#fleet-volume').textContent = v.volume;
  $('#fleet-range').textContent = v.range;
  $('#fleet-best').textContent = v.bestFor;
  tabs.querySelectorAll('button').forEach((b) => {
    const on = b.dataset.id === id;
    b.setAttribute('aria-selected', on);
    b.tabIndex = on ? 0 : -1;
  });
  const panel = $('#fleet-panel');
  panel.classList.remove('is-swapping');
  void panel.offsetWidth;
  panel.classList.add('is-swapping');
  scene?.selectVehicle(id);
}

for (const v of FLEET) {
  const b = document.createElement('button');
  b.type = 'button';
  b.role = 'tab';
  b.dataset.id = v.id;
  b.innerHTML = `<strong>${v.name}</strong><span>${v.payload}</span>`;
  b.addEventListener('click', () => renderVehicle(v.id));
  tabs.append(b);
}
tabs.addEventListener('keydown', (e) => {
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
  const i = FLEET.findIndex((f) => f.id === activeVehicle);
  const next = FLEET[(i + (e.key === 'ArrowRight' ? 1 : -1) + FLEET.length) % FLEET.length];
  renderVehicle(next.id);
  tabs.querySelector(`[data-id="${next.id}"]`).focus();
});
renderVehicle(activeVehicle);

/* ---------- KPIs ---------- */

const shown = { deliveries: 0, onTime: 0, avgMin: 0, utilisation: 0 };
let period = 'year';
let liveTimer = null;
let kpiVisible = false;

function tween(key, to, render, ms = 1100) {
  const from = shown[key];
  if (reducedMotion || !kpiVisible) {
    shown[key] = to;
    render(to);
    return;
  }
  const start = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - start) / ms);
    const v = from + (to - from) * (1 - (1 - t) ** 3);
    shown[key] = v;
    render(v);
    if (t < 1 && shown[key] === v) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function delta(el, value, { unit = '%', goodWhenNegative = false } = {}) {
  const good = goodWhenNegative ? value < 0 : value > 0;
  const sign = value > 0 ? '+' : '−';
  el.textContent = `${sign}${Math.abs(value)}${unit} vs previous`;
  el.classList.toggle('chip--good', good);
  el.classList.toggle('chip--bad', !good);
}

function sparkline(values) {
  const W = 300;
  const H = 80;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pts = values.map((v, i) => [
    (i / (values.length - 1)) * W,
    H - 8 - ((v - min) / (max - min || 1)) * (H - 20),
  ]);
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  $('#kpi-spark .spark__line').setAttribute('d', line);
  $('#kpi-spark .spark__area').setAttribute('d', `${line} L${W} ${H} L0 ${H} Z`);
}

const RING = 2 * Math.PI * 50;

function renderKpis() {
  const d = KPI[period];
  tween('deliveries', d.deliveries, (v) => { $('#kpi-deliveries').textContent = fmt.format(Math.round(v)); });
  tween('onTime', d.onTime, (v) => {
    $('#kpi-ontime').textContent = v.toFixed(1);
    $('#kpi-ring').style.strokeDashoffset = RING * (1 - v / 100);
  });
  tween('avgMin', d.avgMin, (v) => { $('#kpi-time').textContent = Math.round(v); });
  tween('utilisation', d.utilisation, (v) => { $('#kpi-util').textContent = Math.round(v); });

  delta($('#kpi-deliveries-delta'), d.deliveriesDelta);
  delta($('#kpi-ontime-delta'), d.onTimeDelta, { unit: ' pts' });
  delta($('#kpi-time-delta'), d.avgDelta, { unit: ' min', goodWhenNegative: true });
  delta($('#kpi-util-delta'), d.utilDelta, { unit: ' pts' });
  $('#kpi-deliveries-foot').innerHTML = d.live
    ? `<span class="dot dot--live"></span>Counting live. ${d.trendLabel}.`
    : `${d.trendLabel}.`;
  sparkline(d.trend);

  const peak = Math.max(...d.buckets);
  $('#kpi-buckets').innerHTML = d.buckets
    .map((b, i) => `
      <div class="bar">
        <span class="bar__label">${BUCKETS[i]}</span>
        <span class="bar__track"><i style="--w:${(b / peak) * 100}%"></i></span>
        <span class="bar__value">${b}%</span>
      </div>`)
    .join('');
  $('#kpi-classes').innerHTML = FLEET
    .map((v) => `
      <div class="meter">
        <span class="meter__label">${v.name}</span>
        <span class="meter__track"><i style="--w:${d.byClass[v.id]}%"></i></span>
        <span class="meter__value">${d.byClass[v.id]}%</span>
      </div>`)
    .join('');

  clearInterval(liveTimer);
  if (d.live && !reducedMotion) {
    liveTimer = setInterval(() => {
      if (!kpiVisible || document.hidden) return;
      shown.deliveries += 1 + Math.floor(Math.random() * 3);
      $('#kpi-deliveries').textContent = fmt.format(Math.round(shown.deliveries));
    }, 2200);
  }
}

const periodEl = $('#period');
for (const p of PERIODS) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = p.label;
  b.dataset.id = p.id;
  b.setAttribute('aria-pressed', p.id === period);
  b.addEventListener('click', () => {
    period = p.id;
    periodEl.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x.dataset.id === period));
    renderKpis();
  });
  periodEl.append(b);
}

$('#kpi-strip').innerHTML = STRIP.map((s) => `<li><strong>${s.value}</strong><span>${s.label}</span></li>`).join('');
$('#kpi-ring').style.strokeDasharray = RING;
$('#kpi-ring').style.strokeDashoffset = RING;
renderKpis();

// Hold the counters at zero until the dashboard scrolls into view, then run them once.
new IntersectionObserver((entries, obs) => {
  if (!entries.some((e) => e.isIntersecting)) return;
  kpiVisible = true;
  Object.keys(shown).forEach((k) => { shown[k] = 0; });
  renderKpis();
  obs.disconnect();
}, { threshold: 0.2 }).observe($('.kpi-grid'));

/* ---------- Fare estimate ---------- */

let quoteVehicle = 'van';
const distance = $('#quote-distance');
const quoteChips = $('#quote-vehicles');

function renderQuote() {
  const v = FLEET.find((f) => f.id === quoteVehicle);
  const km = Number(distance.value);
  $('#quote-distance-out').textContent = `${km} km`;
  $('#quote-fare').textContent = rupees(v.base + v.perKm * km);
  $('#quote-eta').textContent = `${v.eta} min`;
  distance.style.setProperty('--fill', `${((km - distance.min) / (distance.max - distance.min)) * 100}%`);
  quoteChips.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.id === quoteVehicle));
  $('#quote-note').textContent = '';
}

for (const v of FLEET) {
  const b = document.createElement('button');
  b.type = 'button';
  b.dataset.id = v.id;
  b.innerHTML = `${v.name}<small>${v.payload}</small>`;
  b.addEventListener('click', () => { quoteVehicle = v.id; renderQuote(); });
  quoteChips.append(b);
}
distance.addEventListener('input', renderQuote);
$('#quote-form').addEventListener('submit', (e) => {
  e.preventDefault();
  $('#quote-note').textContent = 'This is a concept site, so bookings are not connected yet. Your estimate is shown above.';
});
renderQuote();

$('#year').textContent = new Date().getFullYear();
startScene();
