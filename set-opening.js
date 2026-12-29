/* The first set: he stands behind the lighting desk, and a pen writes his name on the studio wall. */
import { Mesh, PlaneGeometry, ShaderMaterial, CanvasTexture, NoColorSpace } from './three.js';
import { picture, clamp, mix, calm } from './studio.js';
import { LETTERS, PEN } from './name.js';

const numbers = text => text.match(/-?\d+/g).map(Number), soft = t => t * t * (3 - 2 * t);

/* the name as paint on a canvas: white where the pen has been, black elsewhere */
class Writing {
  constructor(w, h, left, base, size) {
    const make = () => Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d');
    Object.assign(this, { w, h, base, wall: make(), ink: make(), t: 0 });
    const s = size / 1000;
    let x = left;
    this.letters = LETTERS.map(l => { const at = x; x += l.wide * s; return { at, steps: l.shape.match(/[A-Z]/g), v: numbers(l.shape) } });
    this.strokes = PEN.map(p => {
      const v = numbers(p.path), points = [], far = [0];
      for (let i = 0; i < v.length; i += 2) points.push([this.letters[p.on].at + v[i] * s, base - v[i + 1] * s]);
      points.forEach((q, i) => i && far.push(far[i - 1] + Math.hypot(q[0] - points[i - 1][0], q[1] - points[i - 1][1])));
      return { on: p.on, points, far, length: far.at(-1), thick: p.thick * s, done: 0 };
    });
    const time = this.strokes.map(k => (k.length / s) ** .7), rest = 30, all = time.reduce((a, t) => a + t + rest, 0);
    let t = 0;
    this.strokes.forEach((k, i) => { k.start = t / all; k.end = (t + time[i]) / all; t += time[i] + rest });
    this.s = s;
  }
  place(k, d) { const i = clamp(k.far.findIndex(f => f >= d), 1, k.far.length - 1), t = (d - k.far[i - 1]) / (k.far[i] - k.far[i - 1] || 1), [a, b] = [k.points[i - 1], k.points[i]]; return [mix(a[0], b[0], t), mix(a[1], b[1], t)] }
  shape(c, count) {
    c.beginPath();
    for (const l of this.letters.slice(0, count)) {
      let k = 0;
      const X = () => l.at + l.v[k++] * this.s, Y = () => this.base - l.v[k++] * this.s;
      for (const step of l.steps) {
        if (step === 'M') c.moveTo(X(), Y());
        else if (step === 'L') c.lineTo(X(), Y());
        else if (step === 'Q') c.quadraticCurveTo(X(), Y(), X(), Y());
        else if (step === 'C') c.bezierCurveTo(X(), Y(), X(), Y(), X(), Y());
        else c.closePath();
      }
    }
  }
  /* go on writing until moment t (0 to 1); gives back where the pen is */
  to(t) {
    const { ink, wall } = this;
    let count = 0, tip = null;
    ink.lineCap = ink.lineJoin = 'round'; ink.strokeStyle = '#fff';
    for (const k of this.strokes) {
      const d = k.length * soft(clamp((t - k.start) / (k.end - k.start), 0, 1));
      if (d > k.done) {
        ink.lineWidth = k.thick; ink.beginPath(); ink.moveTo(...this.place(k, Math.max(0, k.done - 1)));
        k.points.forEach((p, i) => k.far[i] > k.done && k.far[i] < d && ink.lineTo(...p));
        tip = this.place(k, d); ink.lineTo(...tip); ink.stroke(); k.done = d;
      }
      if (k.done) count = k.on + 1;
    }
    wall.globalCompositeOperation = 'copy';
    if (t < 1) wall.drawImage(ink.canvas, 0, 0); else { wall.fillStyle = '#fff'; wall.fillRect(0, 0, this.w, this.h) }
    wall.globalCompositeOperation = 'source-in'; wall.fillStyle = '#fff'; this.shape(wall, count); wall.fill();
    wall.globalCompositeOperation = 'destination-over'; wall.fillStyle = '#000'; wall.fillRect(0, 0, this.w, this.h);
    wall.globalCompositeOperation = 'source-over';
    this.t = t;
    return tip;
  }
}

export default {
  id: 'opening', file: 'opening.bin',
  shot: { pos: [0, 1.52, 4.72], look: [0, 1.70, 0], fov: 31.4, need: 4.75, tall: { pos: [.30, 1.52, 4.9], look: [.30, 1.62, 0], fov: 40, need: 2.6 } },
  build({ group, on, marks, parts, studio }) {
    // the wall carries the paint: 4.8 m wide, letters .94 m to the font size, standing 1.76 m above the floor
    const wide = 4.80, high = 1.20, low = 1.60, dots = studio.narrow ? 1024 : 2048, name = new Writing(dots, dots * high / wide, (2.40 - 2.27) / wide * dots, (1 - (1.76 - low) / high) * dots * high / wide, .936 / wide * dots);
    const paint = new CanvasTexture(name.wall.canvas); paint.colorSpace = NoColorSpace;
    const wall = parts.cove.material; wall.uniforms.paint.value = paint; wall.defines.PAINT = 1; wall.needsUpdate = true;
    let area = [-wide / 2, low, wide, high]; // where on the wall the paint is
    const tip = studio.glow('#ffe3bd', .62); tip.visible = false; group.add(tip);
    name.to(0);

    const him = new Mesh(new PlaneGeometry(.70, .70), new ShaderMaterial({
      uniforms: { on, map: { value: picture('me.webp') } }, vertexShader: 'varying vec2 u; void main() { u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform sampler2D map; uniform float on; varying vec2 u; void main() { vec4 c = texture2D(map, u); if (c.a < .02) discard; gl_FragColor = vec4(c.rgb * mix(.10, 1., on), c.a); }', transparent: true,
    }));
    him.position.set(...marks.him); him.renderOrder = 2; group.add(him);

    // the small screen on the desk: a market that never stops
    const screen = studio.board(.455, .275, 420); screen.mesh.position.set(...marks.screen); screen.mesh.rotation.set(-.08, -.22, 0, 'YXZ'); screen.mesh.renderOrder = 3; group.add(screen.mesh);
    const bars = []; let price = 50, clock = 0;
    const bar = () => { const open = price; price = clamp(price + (Math.random() - .49) * 13, 14, 86); bars.push([open, Math.max(open, price) + Math.random() * 5, Math.min(open, price) - Math.random() * 5, price]); if (bars.length > 26) bars.shift() };
    for (let i = 0; i < 26; i++) bar();
    const chart = () => {
      const { pen: c, canvas: { width: w, height: h } } = screen; c.fillStyle = '#0a1738'; c.fillRect(0, 0, w, h);
      bars.forEach(([o, a, b, z], i) => { const x = 14 + i * (w - 28) / 26, y = v => h - 12 - v / 100 * (h - 24); c.fillStyle = z >= o ? '#e8f0fa' : '#5c86e0'; c.fillRect(x + 5, y(a), 1.6, y(b) - y(a)); c.fillRect(x, y(Math.max(o, z)), 11, Math.max(2, Math.abs(y(o) - y(z)))) });
      screen.fresh();
    };
    chart();

    const lamp = wall.uniforms.lamp.value, goal = { x: 0, y: 1.9, power: 0, paint: 1 };
    let writing = -1;
    return {
      /* a narrow screen cannot show the wide name behind him, so there it stands smaller above his head */
      fit(narrow) { area = narrow ? [-.94, 2.18, wide * .515, high * .515] : [-wide / 2, low, wide, high]; wall.uniforms.area.value = area },
      write() { writing = 0; name.strokes.forEach(k => k.done = 0); name.ink.clearRect(0, 0, name.w, name.h) },
      finish() { writing = -1; name.strokes.forEach(k => k.done = k.length); name.to(1); paint.needsUpdate = true; tip.visible = false },
      /* the pointer moves a lamp along the wall, a click calls the pen again */
      point(x, y) { const p = studio.aim(group, x, y); goal.x = clamp(p.x, -3, 3); goal.y = clamp(p.y, .6, 3); goal.power = .26 },
      act() { if (writing < 0 && goal.paint) this.write() },
      /* at the end of the page the wall is empty, there the page asks its question */
      wipe(yes) { goal.paint = yes ? 0 : 1 },
      step(t, dt) {
        const k = 1 - Math.exp(-dt * 5); lamp.x += (goal.x - lamp.x) * k; lamp.y += (goal.y - lamp.y) * k; lamp.z += (goal.power - lamp.z) * k * .5; wall.uniforms.dry.value += (goal.paint - wall.uniforms.dry.value) * k;
        if (writing >= 0) {
          writing = Math.min(1, writing + dt / 3.1);
          const p = name.to(writing); paint.needsUpdate = true;
          tip.visible = writing < 1;
          if (p) tip.position.set(area[0] + p[0] / dots * area[2], area[1] + area[3] - p[1] / dots * area[2], .06);
          tip.material.uniforms.power.value = .75 + .25 * Math.sin(t * 34);
          if (writing === 1) writing = -1;
        }
        clock += dt;
        if (clock > .5 && !calm) { clock = 0; bar(); chart() }
      },
    };
  },
};
