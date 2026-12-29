/* Everything the visitor reads and touches: the menu, the project pages with their small instruments, skills, questions, contact.
   The film itself is in main.js. The page also works without it, so every use of window.film asks first. */
const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t;
const make = (tag, text = '', className = '') => Object.assign(document.createElement(tag), { textContent: text, className });
const still = () => document.documentElement.classList.contains('still');

/* ---- the row at the top ---- the white highlight is a copy of all words, cut to the shape of one link; it glides from link to link */
const bar = $('.bar'), links = $$('a', bar), lit = make('div', '', 'lit');
let here = links.at(-1);
lit.append(...links.map(a => make('span', a.textContent, a.className)));
lit.setAttribute('aria-hidden', 'true');
bar.append(lit);
bar.classList.add('ready');
function glide(a) {
  if (!a.offsetWidth) return; // two links are hidden on phones, then the highlight stays where it is
  lit.style.clipPath = `inset(${a.offsetTop}px ${bar.offsetWidth - a.offsetLeft - a.offsetWidth}px ${bar.offsetHeight - a.offsetTop - a.offsetHeight}px ${a.offsetLeft}px round 23px)`;
}
links.forEach(a => ['pointerenter', 'focus'].forEach(e => a.addEventListener(e, () => glide(a))));
['pointerleave', 'focusout'].forEach(e => bar.addEventListener(e, () => glide(here)));

/* the edge of the menu bends what is behind it, where the browser can do that */
function glass() {
  if (!window.chrome || !CSS.supports('backdrop-filter', 'url(#bend)')) return;
  const w = bar.offsetWidth, h = bar.offsetHeight, r = h / 2, c = Object.assign(make('canvas'), { width: w, height: h }), pen = c.getContext('2d'), dots = pen.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = x + .5 - clamp(x + .5, r, w - r), b = y + .5 - r, far = Math.hypot(a, b) || 1, near = clamp(1 - (r - far) / 14, 0, 1) ** 2;
    dots.data.set([128 + 127 * near * a / far, 128 + 127 * near * b / far, 128, 255], (y * w + x) * 4);
  }
  pen.putImageData(dots, 0, 0);
  Object.entries({ href: c.toDataURL(), width: w, height: h }).forEach(([k, v]) => $('#lens').setAttribute(k, v));
  bar.classList.add('bent');
}

/* ---- moving through the studio ---- the camera has one stop for every section and one for every year of the journey */
const spots = $$('.stop:not([data-stop=path]), .era');
let now = spots[0]; // what is in the middle of the screen
$$('a[href^="#"]').forEach(a => a.addEventListener('click', e => {
  const to = $(a.hash), far = Math.abs(spots.findIndex(s => to.contains(s)) - spots.indexOf(now)) > 2;
  if (to.matches('.page')) return; // the address changes and the page opens, see below
  e.preventDefault();
  if (location.hash !== a.hash) history.pushState(null, '', a.hash);
  to.scrollIntoView({ behavior: far || calm || still() ? 'instant' : 'smooth' }); // for a long way the film makes a cut
}));
// the film may stop later on a slow computer: the sections get shorter then, so go back to the one that was on the screen
new MutationObserver(() => still() && now.scrollIntoView({ behavior: 'instant' })).observe(document.documentElement, { attributeFilter: ['class'] });

/* ---- project pages ---- they grow out of the instrument like an app on a phone, and shrink back into it */
const pages = $$('.page'), stage = id => $(`[data-stop=${id}]`), GROW = { duration: 640, easing: 'cubic-bezier(.3, .8, .15, 1)' };
const whole = { transform: 'none', clipPath: 'inset(0 0 0px 0 round 0px)', opacity: 1 };
let strip = null; // the "next project" picture that was pressed; then the page grows out of that
const inText = () => now.closest('#skills, #ask, #path'); // opened from a link in the text: closing the page leads back there

function around(d) { // the place of the instrument on the screen
  const tall = innerWidth < innerHeight, width = innerWidth * (tall ? .72 : .4), height = Math.min(width * .64, innerHeight * .46);
  const set = stage(d.id), x = tall || inText() || !set ? .5 : set.matches('.right') ? .33 : .67, y = tall ? .3 : .47;
  return { left: innerWidth * x - width / 2, top: innerHeight * y - height / 2, width, height };
}
function small({ left, top, width, height }) { // the whole page as a little picture in that place
  const k = width / innerWidth;
  return { transform: `translate(${left}px, ${top}px) scale(${k})`, clipPath: `inset(0 0 ${Math.max(0, innerHeight - height / k)}px 0 round ${24 / k}px)`, opacity: 0 };
}
function show(d) {
  const old = pages.find(p => p.open), start = small(strip ? strip.getBoundingClientRect() : around(d));
  strip = null;
  if (!inText()) stage(d.id)?.scrollIntoView({ behavior: 'instant' }); // behind the page the camera goes to the same set
  d.classList.remove('leaving'); d.showModal(); d.scrollTop = 0;
  const done = () => { old?.close(); setTimeout(() => d.open && window.film?.pause(), 900) };
  if (calm) return done();
  d.animate([start, { opacity: 1, offset: .2 }, whole], GROW).onfinish = done;
}
function hide(d) {
  window.film?.play();
  if (calm) return d.close();
  d.classList.add('leaving');
  d.animate([whole, { opacity: 1, offset: .72 }, small(around(d))], { duration: 460, easing: 'cubic-bezier(.45, 0, .2, 1)', fill: 'forwards' }).onfinish = e => { d.close(); e.target.cancel() };
}
function route() {
  const next = pages.find(d => '#' + d.id === location.hash), now = pages.find(d => d.open);
  if (next && !next.open) show(next); else if (now && !next) hide(now);
}
pages.forEach(d => {
  const leave = () => { try { history.replaceState(null, '', location.pathname) } catch { /* some viewers do not allow it */ } hide(d) };
  $('.shut', d).onclick = leave;
  d.addEventListener('cancel', e => { e.preventDefault(); leave() });
});
$$('.next').forEach(a => a.addEventListener('click', () => strip = a));
addEventListener('hashchange', route);
addEventListener('film:ready', () => pages.some(d => d.open) && window.film.pause());

/* ---- skill or luck ---- a simple rule trades invented days; its result is compared with 2,000 reshuffled ones */
const BARS = 60, DAYS = 250, TRIES = 2000;
const test = $('.test'), field = $('.test canvas'), pen = field.getContext('2d');
const most = (bars, key, from, to) => bars.slice(Math.max(0, from), to).reduce((m, b) => key === 'high' ? Math.max(m, b.high) : Math.min(m, b.low), key === 'high' ? 0 : Infinity);
let trial = null, clock = 0;

function tradeDay(pattern) { // buys when the price breaks out upwards, sells when it falls below the last lows
  const bars = [];
  let price = 1000, drift = 0, at = -1, gain = 0, count = 0;
  for (let i = 0; i < BARS; i++) {
    const bar = { open: price, high: price, low: price };
    if (pattern && i > 8 && bars[i - 1].close > most(bars, 'high', i - 9, i - 1)) drift = .00005; // here a breakout really goes on
    drift *= .9;
    for (let k = 0; k < 6; k++) {
      price *= 1 + drift + (Math.random() + Math.random() + Math.random() - 1.5) * .0013;
      bar.high = Math.max(bar.high, price); bar.low = Math.min(bar.low, price);
    }
    bars.push({ ...bar, close: price });
  }
  for (let i = 8; i < BARS - 1; i++) {
    if (at < 0) { if (i < BARS - 6 && bars[i].close > most(bars, 'high', i - 8, i)) at = i + 1 }
    else if (i === BARS - 2 || (i > at && bars[i].close < most(bars, 'low', Math.max(at, i - 4), i))) { gain += bars[i + 1].open / bars[at].open - 1; count++; at = -1 }
  }
  return { gain, count };
}
function judge(pattern) {
  const days = Array.from({ length: DAYS }, () => tradeDay(pattern)), mean = days.reduce((s, d) => s + d.gain, 0) / DAYS;
  const reach = Math.hypot(...days.map(d => d.gain - mean)) / DAYS; // how far luck usually gets
  const luck = Array.from({ length: TRIES }, () => { let s = 0; for (let i = 0; i < DAYS; i++) s += days[Math.random() * DAYS | 0].gain - mean; return s / DAYS });
  return { pattern, trades: days.reduce((s, d) => s + d.count, 0), dots: luck.map(v => v / reach), rule: mean / reach, better: luck.filter(v => v >= mean).length };
}
function pile() { // every dot gets its place in the histogram, in the order in which it falls
  const W = field.clientWidth, H = field.clientHeight, sharp = Math.min(devicePixelRatio, 2), top = $('.result', test).offsetTop + $('.result', test).offsetHeight, ground = $('.fine', test).offsetTop - 30, x = v => W * (v + 4.2) / 15.5;
  const size = Math.sqrt((ground - top) * W / 15.5 * 1.95 / TRIES), high = []; // as large as the free space allows
  field.width = W * sharp; field.height = H * sharp; pen.setTransform(sharp, 0, 0, sharp, 0, 0);
  Object.assign(trial, { W, H, top, ground, size, x: x(trial.rule), places: trial.dots.map(v => { const c = Math.round(x(v) / size); return [c * size, ground - ((high[c] = (high[c] || 0) + 1) - .5) * size, v >= trial.rule] }) });
}
function drawTrial(t) { // t: seconds since the button was pressed
  const { W, H, top, ground, size, x, places } = trial, landed = t > 1.75, drop = clamp((t - 1.5) / .25, 0, 1) ** 2;
  pen.clearRect(0, 0, W, H);
  for (const better of [false, true]) { // dots that did at least as well as the rule turn amber when its line has landed
    pen.fillStyle = better && landed ? '#ffb45c' : '#86a8ff'; pen.beginPath();
    places.forEach(([px, py, b], i) => {
      const k = clamp((t - i / TRIES * 1.05) / .45, 0, 1);
      if (b !== better || !k) return;
      const y = mix(top, py, k * (.45 + .55 * k));
      pen.moveTo(px + size * .42, y); pen.arc(px, y, size * .42, 0, 7);
    });
    pen.fill();
  }
  pen.fillStyle = 'rgba(255, 255, 255, .5)'; pen.fillRect(0, ground + 1, W, 1);
  if (drop) { pen.fillStyle = '#fff'; pen.fillRect(x - 1.5, top, 3, (ground - top) * drop) }
  if (landed) { pen.font = '600 17px Hanken'; pen.fillText('The rule', x + 10, top + 16) }
}
function run(pattern) {
  const [word, why] = $('.result', test).children, start = performance.now(), mine = ++clock;
  $$('.switch button').forEach((b, i) => b.setAttribute('aria-pressed', !i === pattern));
  trial = judge(pattern); pile();
  word.textContent = why.textContent = '';
  const share = trial.better / TRIES, real = share < .01;
  const verdict = () => {
    word.textContent = real ? 'Real edge' : 'Just luck';
    why.textContent = `${trial.trades} trades. Luck alone does this well in ${share < .001 ? 'fewer than 1 of 1,000' : `about ${Math.max(1, Math.round(share * 100))} of 100`} tries.`
      + (real && !pattern ? ' And yet the prices were pure chance. That can happen, so the real program asks for 13 tests.' : '');
  };
  if (calm) { drawTrial(9); return verdict() }
  requestAnimationFrame(function go(now) {
    if (mine !== clock) return;
    const t = (now - start) / 1000;
    drawTrial(t);
    if (t > 1.9 && !word.textContent) verdict();
    if (t < 2) requestAnimationFrame(go);
  });
}
$$('.switch button').forEach((b, i) => b.onclick = () => run(!i));

/* ---- Smart Roster ---- press a name and that person gets the day off; the gap is explained and can be fixed */
const PEOPLE = ['Asha', 'Ravi', 'Meera'], note = $('.note'), week = $$('.week li').map(li => ({ li, day: $('span', li).textContent, team: $$('b', li).map(b => b.textContent) }));
function plan(day, off, fixed) {
  const spare = day && PEOPLE.find(p => !day.team.includes(p));
  week.forEach(d => {
    $$('b, button', d.li).forEach(b => b.remove());
    d.li.append(...d.team.map(name => {
      const gone = d === day && name === off, b = make('button', gone && fixed ? spare : name, gone ? fixed ? 'covers' : 'gone' : '');
      b.type = 'button'; b.onclick = () => plan(d, name);
      return b;
    }));
  });
  const next = make('button', fixed ? 'Start again' : `Let ${spare} cover`, 'go');
  next.type = 'button'; next.onclick = () => fixed ? plan() : plan(day, off, true);
  if (!day) note.textContent = 'Every day needs two people. Press a name to give that person the day off.';
  else note.replaceChildren(fixed ? `${spare} covers ${day.day} for ${off}. The day has two people again. ` : `${day.day} is one person short, because ${off} is off. ${spare} is free that day and can cover. `, next);
}
plan();

/* ---- Sol Wave ---- solar panels at night, and a round lens that sees heat */
const eyepiece = $('.lens canvas'), HOT = [[.245, .36, 1], [.755, .3, .8], [.55, .7, 1.2]]; // three failing cells: place and strength
const HEAT = [[20, 48, 104], [38, 74, 134], [130, 84, 82], [226, 98, 64], [255, 190, 86], [255, 246, 222]]; // from cold to hot
const eye = { x: .4, y: .5, toX: .4, toY: .5, hand: false, on: false };
let views = null;
function panels(W, H, heat) { // the same field twice: as we see it at night, and as heat
  const c = Object.assign(make('canvas'), { width: W, height: H }), g = c.getContext('2d'), across = W > H ? 6 : 3, gap = W * .007, w = W / across - gap, h = w * .6, cw = w / 10, ch = h / 6, down = Math.ceil(H / (h + gap)) + 1;
  g.fillStyle = heat ? '#0b1a3a' : '#04070e'; g.fillRect(0, 0, W, H);
  for (let r = 0; r < down; r++) for (let n = 0; n < across; n++) {
    const left = n * (w + gap) + gap / 2, top = (H - down * (h + gap)) / 2 + r * (h + gap);
    if (!heat) { g.strokeStyle = '#33425e'; g.lineWidth = Math.max(1, gap * .16); g.strokeRect(left, top, w, h) }
    for (let i = 0; i < 60; i++) {
      const x = left + i % 10 * cw, y = top + (i / 10 | 0) * ch, shade = (n * 7 + r * 5 + i * 13) % 11 / 11;
      if (heat) {
        const t = clamp(.12 * shade + HOT.reduce((sum, [hx, hy, power]) => sum + power * Math.exp(-(((x + cw / 2 - hx * W) / cw) ** 2 + ((y + ch / 2 - hy * H) / ch) ** 2) / 2.6), 0), 0, .999) * 5, k = t | 0;
        g.fillStyle = `rgb(${HEAT[k].map((v, j) => mix(v, HEAT[k + 1][j], t - k) | 0)})`;
      } else g.fillStyle = `rgb(${13 + shade * 5 | 0}, ${25 + shade * 8 | 0}, ${50 + shade * 14 | 0})`;
      g.beginPath(); g.roundRect(x + cw * .05, y + ch * .05, cw * .9, ch * .9, cw * .12); g.fill();
    }
    g.fillStyle = heat ? 'rgba(255, 255, 255, .07)' : 'rgba(160, 182, 220, .13)'; // the thin wires on the cells
    for (let i = 0; i < 20; i++) g.fillRect(left + (i + .5) * cw / 2, top, Math.max(1, cw * .022), h);
  }
  return c;
}
function look() {
  const g = eyepiece.getContext('2d'), { width: W, height: H } = eyepiece, R = Math.min(W, H) * .25, x = eye.x * W, y = eye.y * H;
  g.drawImage(views[0], 0, 0);
  g.save(); g.beginPath(); g.arc(x, y, R, 0, 7); g.clip(); g.drawImage(views[1], 0, 0); g.restore();
  g.lineWidth = R * .04; g.strokeStyle = '#f3f6f8'; g.beginPath(); g.arc(x, y, R, 0, 7); g.stroke();
}
function watch(time) {
  if (!eye.on) return;
  if (!eye.hand) [eye.toX, eye.toY] = HOT[Math.floor(time / 3200) % 3]; // nobody holds the lens: it goes from one hot cell to the next
  const speed = eye.hand ? .22 : .03;
  eye.x = mix(eye.x, eye.toX, speed); eye.y = mix(eye.y, eye.toY, speed);
  look(); requestAnimationFrame(watch);
}
eyepiece.addEventListener('pointermove', e => {
  const r = eyepiece.getBoundingClientRect();
  eye.toX = (e.clientX - r.left) / r.width; eye.toY = (e.clientY - r.top) / r.height; eye.hand = true;
  if (calm) { eye.x = eye.toX; eye.y = eye.toY; look() }
});
eyepiece.addEventListener('pointerleave', () => eye.hand = false);
new IntersectionObserver(([e]) => {
  eye.on = e.isIntersecting && !calm;
  if (!e.isIntersecting) return;
  const sharp = Math.min(devicePixelRatio, 1.5), W = Math.round(eyepiece.clientWidth * sharp), H = Math.round(eyepiece.clientHeight * sharp);
  if (eyepiece.width !== W || !views) { eyepiece.width = W; eyepiece.height = H; views = [panels(W, H, false), panels(W, H, true)] }
  look(); if (eye.on) requestAnimationFrame(watch);
}).observe(eyepiece);
new IntersectionObserver(([e]) => { if (e.isIntersecting && !trial) run(true) }, { threshold: .45 }).observe(test);

/* ---- skills ---- a skill turns the lamps on over the projects that use it; other skills of these projects stay bright */
const words = $('.words'), proof = $('.proof'), hint = [...proof.childNodes];
const uses = b => (b?.dataset.in || b?.dataset.was || '').split(' ').filter(Boolean);
let kept = null, soon = 0;
function pick(b) {
  const ids = uses(b);
  words.classList.toggle('on', !!b);
  $$('button', words).forEach(x => { x.setAttribute('aria-pressed', x === b); x.classList.toggle('kin', uses(x).some(id => ids.includes(id))) });
  window.film?.pick(ids.length ? ids : null);
  if (!b) return proof.replaceChildren(...hint);
  const names = ids.flatMap((id, i) => [i ? i < ids.length - 1 ? ', ' : ' and ' : '', Object.assign(make('a', $(`#${id} h2`).textContent), { href: '#' + id })]);
  proof.replaceChildren(...!ids.length ? [`I know ${b.textContent}, but none of these projects uses it. Ask me about it.`] : [b.textContent + (b.dataset.was ? ' was in an earlier version of ' : ' is in '), ...names, '.']);
}
const drop = () => { clearTimeout(soon); if (kept || words.matches('.on')) pick(kept = null) };
$$('button', words).forEach(b => {
  b.type = 'button';
  b.addEventListener('pointerenter', e => { clearTimeout(soon); if (e.pointerType === 'mouse' && !kept) soon = setTimeout(pick, 90, b) }); // a pointer that only passes by changes nothing
  b.addEventListener('focus', () => kept || pick(b));
  b.onclick = () => { clearTimeout(soon); pick(kept = kept === b ? null : b) };
});
stage('over').addEventListener('pointerleave', () => kept || drop());

/* ---- questions ---- BM25 keyword search over the lines on the wall */
const STOP = new Set('a an and are as at be been built by can did do does for from has have he his how i in is it me my of on or tell the their there to was what which who with you your any about worked know good him this that use used system systems build building'.split(' '));
const stems = t => (t.toLowerCase().match(/[a-z0-9.+]+/g) || []).map(w => w.replace(/\.+$/, '')).filter(w => w && !STOP.has(w)).map(w => w.length > 3 ? w.replace(/(ing|ed|s)$/, '') : w);
const pieces = (text, tag) => text.split(/([A-Za-z0-9.+]+)/).map(part => { const [stem] = stems(part); return stem ? Object.assign(make(tag, part), { stem }) : part });
const LINES = $$('.wall li').map(li => {
  const text = li.textContent, { from, more, page } = li.dataset;
  li.replaceChildren(...pieces(text, 'i'), ' ');
  return { li, text, from, page, words: stems(`${from} ${text} ${more}`) };
});
const average = LINES.reduce((s, l) => s + l.words.length, 0) / LINES.length;
function search(q) {
  const terms = [...new Set(stems(q))];
  const found = LINES.map(l => {
    let score = 0;
    for (const t of terms) {
      const f = l.words.filter(w => w === t).length, n = LINES.filter(o => o.words.includes(t)).length;
      if (f) score += Math.log(1 + (LINES.length - n + .5) / (n + .5)) * f * 2.2 / (f + 1.2 * (.25 + .75 * l.words.length / average));
    }
    return { ...l, score };
  }).filter(l => l.score > 0).sort((a, b) => b.score - a.score).slice(0, 3);
  return found.filter(l => l.score >= found[0].score * .45);
}
function brighten(q) { // words and lines on the wall that fit light up, already while typing
  const terms = stems(q), found = search(q);
  $$('.wall i').forEach(i => i.classList.toggle('on', terms.some(t => i.stem === t || (t.length > 2 && i.stem.startsWith(t)))));
  LINES.forEach(l => l.li.classList.toggle('hit', found.some(f => f.li === l.li)));
  return found;
}
function answer(q) {
  const box = $('#answer'), found = brighten(q), [best] = found, terms = new Set(stems(q)), line = make('p', '', 'best found');
  if (!best) { line.append('I haven’t written anything about that, so I won’t guess. ', Object.assign(make('a', 'Send me an email'), { href: '#contact' }), ' and I’ll answer it myself.'); return box.replaceChildren(line) }
  line.append(...pieces(best.text, 'span'));
  $$('span', line).forEach(s => terms.has(s.stem) && s.replaceWith(make('mark', s.textContent)));
  const source = make('p', 'Source: ', 'from'), more = ['', ' One more line that fits is lit on the wall.', ' Two more lines that fit are lit on the wall.'][found.length - 1];
  source.append(best.page ? Object.assign(make('a', best.from), { href: '#' + best.page }) : best.from, '.' + more);
  const start = best.li.getClientRects()[0];
  box.replaceChildren(line, source);
  if (calm) return;
  const end = line.getBoundingClientRect(), k = parseFloat(getComputedStyle(best.li).fontSize) / parseFloat(getComputedStyle(line).fontSize); // it comes forward from its place on the wall
  line.animate({ transform: [`translate(${start.left - end.left}px, ${start.top - end.top}px) scale(${k})`, 'none'], opacity: [.4, 1] }, { duration: 700, easing: 'cubic-bezier(.2, .8, .2, 1)' });
  source.animate({ opacity: [0, 0, 1] }, 900);
}
const question = $('#q');
question.addEventListener('input', () => brighten(question.value));
brighten(question.placeholder);
$('[data-stop=ask] form').onsubmit = e => { e.preventDefault(); answer(question.value = question.value.trim() || question.placeholder) };
$$('.tries button').forEach(b => b.onclick = () => answer(question.value = b.textContent));

/* ---- contact ---- */
const mail = $('.mail a'), said = $('.mail span');
mail.onclick = e => {
  if (!navigator.clipboard) return; // then the mail program opens
  e.preventDefault();
  navigator.clipboard.writeText(mail.textContent).then(() => said.textContent = 'Copied. Now paste it into your mail.', () => location.href = mail.href);
};

/* ---- what is on the screen ---- */
const spy = new IntersectionObserver(list => list.forEach(({ target, isIntersecting }) => {
  if (!isIntersecting) return;
  now = target;
  const stop = target.closest('.stop'), page = pages.find(d => d.id === stop.dataset.stop);
  glide(here = links.find(a => a.hash === '#' + (stop.id || 'work')) || links.at(-1)); // stops without an id are projects; the opening has no link, there "Hire me" is lit
  $('.top').classList.toggle('inside', stop !== spots[0]);
  if (page) $('.plate', page).loading = 'eager'; // have the picture ready before the page opens
  if (stop.id !== 'skills') drop();
}), { rootMargin: '-50% 0px' });
spots.forEach(s => spy.observe(s));

document.fonts.ready.then(() => { glide(here); glass() });
addEventListener('resize', () => { glide(here); glass(); if (trial && pages[0].open) { pile(); drawTrial(9) } });
route();
