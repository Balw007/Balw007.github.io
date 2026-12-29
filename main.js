/* Connects the page to the studio: where the page is scrolled to decides where the camera stands. */
import { Studio, clamp, ease, calm } from './studio.js';
import opening from './set-opening.js';
import trade from './set-trade.js';
import nyaay from './set-nyaay.js';
import datacheckup from './set-datacheckup.js';
import sepguard from './set-sepguard.js';
import roster from './set-roster.js';
import solwave from './set-solwave.js';
import hall from './hall.js';

/* every section of the page has one stop of the camera, or several that it passes one after another */
const STOPS = {
  open: { set: 'opening' },
  back: { set: 'opening', pos: [-1.9, 2.3, 10.2], look: [.15, 1.35, 0], fov: 38, need: 8.6, tall: { pos: [-.6, 2.2, 10.6], look: [.2, 1.5, 0], fov: 46, need: 6.4 } },
  trade: { set: 'trade' }, nyaay: { set: 'nyaay' }, datacheckup: { set: 'datacheckup' }, sepguard: { set: 'sepguard' }, roster: { set: 'roster' }, solwave: { set: 'solwave' },
  over: { set: 'solwave', all: true, pos: [-10.6, 34, 37], look: [-10.6, 0, 13.4], fov: 40, need: 53, tall: { pos: [0, 49, 58], look: [0, 0, 23.6], fov: 50, need: 30 } },
  ask: { set: 'solwave', all: true, dim: .26, pos: [6.6, 1.5, 9.4], look: [7.6, 1.7, 0], fov: 40, tall: {} },
  path: [
    { set: 'opening', all: true, dim: .22, pos: [6.4, 2.6, 9.6], look: [7.4, 1.6, 0], fov: 42, tall: {} },
    { set: 'nyaay', all: true, dim: .22, pos: [-6.4, 3.2, 10.0], look: [-7.2, 1.5, 0], fov: 42, tall: {} },
    { set: 'sepguard', all: true, dim: .22, pos: [6.4, 2.4, 9.6], look: [7.4, 1.5, 0], fov: 42, tall: {} },
  ],
  end: { set: 'opening', mid: { pos: [.30, 1.52, 4.9], look: [.30, 1.22, 0], fov: 40, need: 2.75 }, tall: { pos: [.30, 1.52, 4.9], look: [.30, .95, 0], fov: 40, need: 2.6 } }, // lower, so that the longer text stays clear of him
};

const root = document.documentElement, canvas = document.querySelector('#studio'), sections = [...document.querySelectorAll('[data-stop]')];
const able = () => {
  if (calm || !('DecompressionStream' in window) || navigator.connection?.saveData) return false;
  const gl = document.createElement('canvas').getContext('webgl2'), card = gl?.getExtension('WEBGL_debug_renderer_info');
  return !!gl && !/swiftshader|llvmpipe|basic render/i.test(card ? gl.getParameter(card.UNMASKED_RENDERER_WEBGL) : ''); // without a graphics card the pictures are the better choice
};

if (!able()) root.classList.add('still'); // the pictures of the sets take over
else {
  const film = new Studio(canvas, [opening, trade, nyaay, datacheckup, sepguard, roster, solwave, hall]);
  const names = sections.map(s => s.dataset.stop), list = names.flatMap(n => STOPS[n]);
  let marks = [], paused = false;
  film.stops(list);

  const measure = () => {
    marks = sections.flatMap((s, i) => { const n = [STOPS[names[i]]].flat().length, top = s.getBoundingClientRect().top + scrollY; return Array.from({ length: n }, (_, k) => top + s.offsetHeight * (k + .5) / n) });
    marks[0] = innerHeight / 2; marks[marks.length - 1] = Math.min(marks.at(-1), document.documentElement.scrollHeight - innerHeight / 2);
    film.resize();
  };
  /* the number of the stop in the middle of the screen; around every stop the camera rests */
  const where = () => {
    const y = scrollY + innerHeight / 2;
    let i = marks.findIndex((m, k) => y < (marks[k + 1] ?? Infinity));
    i = clamp(i, 0, marks.length - 2);
    return i + ease(clamp((clamp((y - marks[i]) / (marks[i + 1] - marks[i]), 0, 1) - .24) / .52, 0, 1));
  };
  const here = () => { const s = film.sets[list[Math.round(film.at)].set]; return s.on.value > .5 ? s.live : null };

  addEventListener('resize', measure);
  new ResizeObserver(measure).observe(document.querySelector('main'));
  const point = e => {
    film.pointer.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2);
    if (!paused) here()?.point?.(film.pointer.x, film.pointer.y);
  };
  addEventListener('pointermove', point, { passive: true });
  addEventListener('click', e => { if (paused || e.target.closest('a, button, input, label, dialog')) return; point(e); here()?.act?.('click') });

  window.film = {
    pick(ids) { film.picked = ids && ids.length ? ids : null },
    pause() { paused = true },
    play() { paused = false; film.then = 0 },
  };

  const loop = now => {
    if (film.weak) { root.classList.replace('live', 'still'); return }
    requestAnimationFrame(loop);
    if (paused || document.hidden) return;
    film.frame(where(), now);
    film.sets.opening.live.wipe(film.at > list.length - 1.5);
  };

  /* the lamps come on with a flicker, then the pen starts */
  const lights = () => new Promise(done => {
    const s = film.sets.opening, t0 = performance.now() + 250; s.held = true; s.on.value = 0;
    const beat = [[0, 0], [90, .75], [150, .1], [330, .15], [380, .9], [440, .35], [560, .5], [1300, 1]];
    (function step() { const t = performance.now() - t0, i = beat.findIndex(b => b[0] > t); if (i < 0) { s.on.value = 1; s.held = false; return done() } if (i > 0) { const [a, b] = [beat[i - 1], beat[i]]; s.on.value = a[1] + (b[1] - a[1]) * (t - a[0]) / (b[0] - a[0]) } requestAnimationFrame(step) })();
  });

  (async () => {
    try {
      await film.raise('opening');
      measure(); film.at = where(); requestAnimationFrame(loop); root.classList.add('live'); dispatchEvent(new Event('film:ready'));
      if (film.at < .5) { await lights(); film.sets.opening.live.write() } else film.sets.opening.live.finish();
      await Promise.all(['40px Rozha', '600 40px Hanken'].map(f => document.fonts.load(f))).catch(() => {}); // the sets have writing on them
      // the rest comes one after another, always the set nearest to the visitor
      const far = id => id === 'hall' ? 1.5 : Math.min(...list.map((s, i) => s.set === id ? Math.abs(i - film.at) : 99));
      for (let left = film.order.map(s => s.id).filter(id => id !== 'opening'); left.length; left.shift()) { left.sort((a, b) => far(a) - far(b)); await film.raise(left[0]).catch(e => console.warn(e.message)) }
    } catch (e) { console.warn(e.message); root.classList.add('still') }
  })();
}
