// Eat Sum web page. To announce the release, put the App Store address here.
// (index.html also says "Coming to iPhone." for people without script: change it there too.)
const APP_URL = '';

// ---------- the app's own number code (src/number.js, copied; only "export" removed) ----------
(() => {
// The big number. Its height is the share of the day still left; its width stretches to fill the line.
const FACE = '"NNC Number"';
const WEIGHT = 900;
// The face goes down to 50, but there the slit inside a zero is 3 px and closes up on a screen.
// From 54 it stays above 5 px at full height, in the full weight.
const WIDTH_MIN = 54;
const WIDTH_MAX = 150;
const DURATION = 450;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// H = 60 + share x 130. On short screens no more than 24% of the screen, never under 52.
function heightFor(share, viewportHeight = Infinity) {
  const h = 60 + clamp(Number.isFinite(share) ? share : 0, 0, 1) * 130;
  return Math.max(52, Math.min(h, viewportHeight * 0.24));
}

// The height share of a day: what is left over the goal plus what was burned and counted.
const shareLeft = (left, goal, counted) => (goal + counted > 0 ? clamp(left / (goal + counted), 0, 1) : 0);

// Font size and width axis that make the number `height` tall inside `width`.
// `measure(size, axis)` returns the text's width; `cap` is the figure height per font size.
function fit({ height, width, cap, measure }) {
  let size = height / cap;
  let axis = WIDTH_MIN;
  const narrow = measure(size, WIDTH_MIN);
  if (narrow > width) size *= width / narrow;
  else if (measure(size, WIDTH_MAX) <= width) axis = WIDTH_MAX;
  else {
    let lo = WIDTH_MIN, hi = WIDTH_MAX;
    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) / 2;
      if (measure(size, mid) > width) hi = mid; else lo = mid;
    }
    axis = lo;
  }
  return { size, axis, height: cap * size };
}

const easeOut = t => 1 - (1 - t) ** 3;

// Plain figures, no comma; a true minus sign.
const figures = n => String(Math.round(n)).replace('-', '\u2212');

let metricsCache = null;
function metrics() {
  if (metricsCache) return metricsCache;
  const c = document.createElement('canvas').getContext('2d');
  c.font = `${WEIGHT} 200px ${FACE}`;
  const m = c.measureText('0');
  const out = {
    cap: (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) / 200,
    top: m.actualBoundingBoxAscent / 200,
    asc: m.fontBoundingBoxAscent / 200,
    des: m.fontBoundingBoxDescent / 200,
  };
  // Only keep it once the face is really there; a fallback font has other figures.
  if (document.fonts.check(`${WEIGHT} 100px ${FACE}`)) metricsCache = out;
  return out;
}

const loadFace = () => document.fonts.load(`${WEIGHT} 100px ${FACE}`, '0123456789').catch(() => []);
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function draw(el, text, height, width) {
  let span = el.firstElementChild;
  if (!span) {
    el.textContent = '';
    span = document.createElement('span');
    el.append(span);
  }
  span.textContent = text;
  const m = metrics();
  const set = (size, axis) => {
    span.style.fontSize = size + 'px';
    span.style.fontVariationSettings = `'wdth' ${axis}, 'wght' ${WEIGHT}`;
    return span.getBoundingClientRect().width;
  };
  const room = width || el.clientWidth || 357;
  const r = fit({ height, width: room, cap: m.cap, measure: set });
  set(r.size, r.axis);
  // Put the top of the figures at the top of the box, and give the box exactly their height.
  const baseline = (r.size - (m.asc + m.des) * r.size) / 2 + m.asc * r.size;
  span.style.top = (m.top * r.size - baseline) + 'px';
  el.style.height = r.height + 'px';
  return r;
}

const states = new WeakMap();

// Show `value` (a number, or text such as "") in `el`. Counts from the old value when asked to.
function setNumber(el, value, share, { animate = false, width, viewport = window.innerHeight, height } = {}) {
  const old = states.get(el);
  if (old?.frame) cancelAnimationFrame(old.frame);
  const target = height ?? heightFor(share, viewport);
  const state = { value, height: target, frame: 0 };
  states.set(el, state);
  const text = v => (typeof v === 'number' ? figures(v) : v);
  const from = old && typeof old.value === 'number' ? old : null;
  const move = animate && from && typeof value === 'number' && !reduced() && (from.value !== value || from.height !== target);
  if (!move) { draw(el, text(value), target, width); return; }
  const start = performance.now();
  const step = now => {
    const t = clamp((now - start) / DURATION, 0, 1), k = easeOut(t);
    state.value = t === 1 ? value : Math.round(from.value + (value - from.value) * k);
    state.height = from.height + (target - from.height) * k;
    draw(el, figures(state.value), state.height, width);
    state.frame = t < 1 ? requestAnimationFrame(step) : 0;
    if (t === 1) { state.value = value; state.height = target; }
  };
  draw(el, figures(from.value), from.height, width);
  state.value = from.value;
  state.height = from.height;
  state.frame = requestAnimationFrame(step);
}

// After a rotation or a font change: fit again to the width there is now.
function refit(el) {
  const s = states.get(el);
  if (s && !s.frame) draw(el, typeof s.value === 'number' ? figures(s.value) : s.value, s.height);
}

// ---------- the page ----------
const $ = id => document.getElementById(id);
const hero = $('hero'), stage = $('stage'), num = $('num'), watch = $('watch');
const GOAL = 2000, WATCH = 512;
const comma = n => n.toLocaleString('en-US');
let eaten = 0, burned = 0, drawnFor = null;

if (APP_URL) {
  const a = document.createElement('a');
  a.href = APP_URL;
  a.textContent = 'Get it on the App Store';
  $('where').replaceChildren(a);
}

// Full height fills the line with "2000" as far as the window's height allows, and never less than fills it
// at the widest. The least height is high enough that three figures still fill the line.
function heights() {
  const room = num.clientWidth;
  const full = Math.max(room / 5.637, Math.min(room / 2.283, innerHeight - 420));
  const floor = clamp(room / (4.096 * full), 60 / 190, 0.68);
  stage.style.height = Math.ceil(full) + 'px';
  drawnFor = { room, h: innerHeight };
  return share => full * (floor + (1 - floor) * share);
}
let heightOf;

function show(animate) {
  const left = GOAL + burned - eaten, over = left < 0;
  const share = shareLeft(left, GOAL, burned);
  setNumber(num, Math.abs(left), share, { animate, height: heightOf(share) });
  hero.classList.toggle('over', over);
  const label = over ? 'calories over goal' : 'calories left';
  $('spoken-number').textContent = comma(Math.abs(left)) + ' ';
  $('caption').textContent = label;
  $('burned').textContent = '+ ' + comma(burned);
  $('eaten').textContent = '\u2212 ' + comma(eaten);
  return `${comma(Math.abs(left))} ${label}.`;
}

function record(name, value, note) {
  const li = document.createElement('li');
  const a = document.createElement('span'), b = document.createElement('b');
  a.textContent = name;
  b.textContent = value;
  li.append(a, b);
  $('list').append(li);
  $('log').hidden = false;
  $('status').textContent = `${show(true)} ${note}`;
}

$('play').addEventListener('click', ev => {
  const chip = ev.target.closest('.chip');
  if (!chip) return;
  if (chip === watch) {
    if (burned) return;
    burned = WATCH;
    watch.setAttribute('aria-disabled', 'true');
    record('Apple Watch', '+ ' + comma(WATCH), 'Apple Watch added.');
  } else {
    const kcal = Number(chip.dataset.kcal);
    eaten += kcal;
    record(chip.dataset.name, comma(kcal), `${chip.dataset.name} added.`);
  }
});

// Safari on iPhone shows the pressed state only when something listens for touches.
document.addEventListener('touchstart', () => {}, { passive: true });

$('again').addEventListener('click', () => {
  eaten = burned = 0;
  watch.removeAttribute('aria-disabled');
  $('list').replaceChildren();
  $('log').hidden = true;
  $('status').textContent = `The day starts over. ${show(true)}`;
  document.querySelector('.chip').focus();
});

loadFace().then(() => {
  heightOf = heights();
  num.style.lineHeight = 'normal';
  $('play').hidden = false;
  show(false);
  // Draw again when the line's width changes (rotation, window, text size) or the window's height changes a lot.
  // A phone's toolbar coming and going is no reason to redraw.
  const again = () => {
    if (num.clientWidth === drawnFor.room && Math.abs(innerHeight - drawnFor.h) < 140) return;
    heightOf = heights();
    show(false);
  };
  addEventListener('resize', again);
  new ResizeObserver(again).observe(num);
});
})();
