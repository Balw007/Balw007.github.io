/* Intraday Truth Checker: candles on a conveyor that a simple rule buys and sells, a tower with thirteen lamps, one for each test,
   and a lever that changes the market. The lamps show what the project really found. */
import { BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, CylinderGeometry, Group, InstancedMesh, LinearFilter, Matrix4, Mesh, NoColorSpace, PlaneGeometry, ShaderMaterial, SphereGeometry, Vector3 } from './three.js';
import { solid, clamp, mix, ease, calm } from './studio.js';

const SLOTS = 10, LOW = .78, HIGH = 2.92, FOOT = .37;       // candles on the conveyor, and the heights between which the price moves
const BEAT = 2.5;                                           // seconds for one candle
const WHITE = [.965, .975, .985], BLUE = [.50, .66, .96], STEEL = [.50, .54, .60], MINT = [.56, .89, .71], AMBER = [1, .75, .45], RED = [1, .50, .44], OFF = [.13, .19, .34];
/* the nine strategies of the project; all of them passed the first test (enough days with trades) and the tenth (bearable falls), and no other */
const STRATEGIES = ['Afternoon\ntrend', 'Trend with\ntwo averages', 'Failed\nbreakout', 'Morning\nmomentum', 'Opening\nbreakout', 'Breakout from\na quiet spell', 'Stretched\nmove', 'New high or low\nwith heavy trading', 'Return to the\nday’s average'];
const PASSED = [0, 9];

/* ---- the market ---- six steps make a bar; in the market with a pattern a breakout really goes on */
const highest = (bars, from, to) => { let v = -1e9; for (let i = Math.max(0, from); i < to; i++) v = Math.max(v, bars[i].high); return v };
const lowest = (bars, from, to) => { let v = 1e9; for (let i = Math.max(0, from); i < to; i++) v = Math.min(v, bars[i].low); return v };
class Market {
  constructor(pattern, price = 1) { Object.assign(this, { pattern, price, drift: 0, bars: [] }) }
  next() {
    const { bars } = this, n = bars.length, way = [this.price];
    if (this.pattern && n > 8 && bars[n - 1].close > highest(bars, n - 9, n - 1)) this.drift = .00009;
    this.drift *= .9;
    for (let k = 0; k < 6; k++) way.push(this.price *= 1 + this.drift + (Math.random() + Math.random() + Math.random() - 1.5) * .0013);
    const bar = { way, open: way[0], close: this.price, high: Math.max(...way), low: Math.min(...way) };
    bars.push(bar);
    return bar;
  }
}
/* one day of 60 bars: buy above the highest high of eight bars, sell below the lowest low of four; the result is in shares of the price, after costs */
function day(pattern) {
  const market = new Market(pattern), { bars } = market;
  for (let i = 0; i < 60; i++) market.next();
  let at = -1, sum = 0;
  for (let i = 8; i < 59; i++) {
    const { close } = bars[i];
    if (at < 0) { if (i < 54 && close > highest(bars, i - 8, i)) at = i + 1 }
    else if (i === 58 || (i > at && close < lowest(bars, Math.max(at, i - 4), i))) { sum += bars[i + 1].open / bars[at].open - 1.0016; at = -1 }
  }
  return sum;
}
/* is the profit of 250 days more than luck? 2,000 redraws of the days with their average set to zero; done in small pieces, so that nothing stutters */
function* examine(pattern) {
  const days = [];
  while (days.length < 250) { days.push(day(pattern)); yield days.length / 500 }
  const average = days.reduce((a, b) => a + b) / 250;
  let hits = 0;
  for (let r = 1; r <= 2000; r++) {
    let sum = 0;
    for (let i = 0; i < 250; i++) sum += days[Math.random() * 250 | 0];
    if (sum / 250 - average >= average) hits++;
    if (r % 10 === 0) yield .5 + r / 4000;
  }
  return hits / 2000 < .05;
}

/* ---- materials ---- */
const LIT = 'uniform float on; vec3 lit(vec3 c) { return mix(vec3(.30, .40, .62) * dot(c, vec3(.3, .55, .15)) * .34, c, on); }';
/* many small pieces in one go. The sixteen numbers of a piece: half its size and the radius of its edges, its place and its own light, its colour */
function pieces(geometry, on, count) {
  const mesh = new InstancedMesh(geometry, new ShaderMaterial({
    uniforms: { on },
    vertexShader: `attribute vec3 side; varying vec3 n, k, p; varying float glow;
      void main() { vec3 half_ = instanceMatrix[0].xyz; float r = min(instanceMatrix[0].w, min(half_.x, min(half_.y, half_.z)));
        vec4 q = vec4(instanceMatrix[1].xyz + side * (half_ - r) + position * r, 1.); k = instanceMatrix[2].xyz; glow = instanceMatrix[1].w;
        n = mat3(modelMatrix) * position; p = q.xyz; gl_Position = projectionMatrix * modelViewMatrix * q; }`,
    fragmentShader: `${LIT} varying vec3 n, k, p; varying float glow;
      void main() { vec3 m = normalize(n); // the warm lamp from the right, a cool one from the left, light from above, and blue from the wall and the floor
        vec3 light = vec3(1., .97, .925) * .70 * max(0., dot(m, normalize(vec3(.46, .42, .78)))) + vec3(.80, .88, 1.) * .20 * max(0., dot(m, normalize(vec3(-.62, .2, .75)))) + vec3(.88, .94, 1.) * (.31 + .12 * m.y) + vec3(.10, .20, .52) * .34 * (.5 - .5 * m.y) * (1.2 - m.z);
        vec3 c = k * light * mix(.90, 1.06, smoothstep(.5, 2.7, p.y)); gl_FragColor = vec4(mix(lit(c), min(vec3(1.), k * 1.05), glow), 1.); }`,
  }), count);
  mesh.frustumCulled = false;
  return mesh;
}
/* a box with round edges of the size 1: `side` says to which corner a point belongs, its position is the way from there */
function pebble(steps = 2) {
  const position = [], side = [], index = [];
  for (let axis = 0; axis < 3; axis++) for (const s of [-1, 1]) {
    const start = position.length / 3, w = steps * 2 + 2, u = (axis + 1) % 3, v = (axis + 2) % 3, turn = i => { const a = (i <= steps ? i / steps - 1 : (i - steps - 1) / steps) * Math.PI / 4; return [Math.tan(a), i <= steps ? -1 : 1] };
    for (let i = 0; i < w; i++) for (let j = 0; j < w; j++) {
      const [a, x] = turn(i), [b, y] = turn(j), p = [0, 0, 0], q = [0, 0, 0], l = Math.hypot(1, a, b);
      p[axis] = s / l; p[u] = a / l; p[v] = b / l; q[axis] = s; q[u] = x; q[v] = y; position.push(...p); side.push(...q);
      if (i && j) { const c = start + i * w + j, f = [c - w - 1, c - 1, c, c - w - 1, c, c - w]; index.push(...(s > 0 ? f : f.reverse())) }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3)); g.setAttribute('side', new BufferAttribute(new Float32Array(side), 3)); g.setIndex(index);
  return g;
}
const set = (mesh, i, ...numbers) => mesh.instanceMatrix.array.set(numbers, i * 16);

export default {
  id: 'trade', file: 'trade.bin',
  shot: { pos: [-.30, 1.72, 7.5], look: [-.30, 1.50, 0], fov: 34, need: 7.7, tall: { pos: [1.36, 1.70, 7.4], look: [1.46, 1.52, 0], fov: 40, need: 3.62 } },
  async build({ group, on, marks, studio }) {
    await Promise.all([['Studio Rozha', 'rozha.woff2']].map(async ([name, file]) => document.fonts.add(await new FontFace(name, `url(${file})`).load())));
    const a = new Vector3(...marks['row a']), b = new Vector3(...marks['row b']), GAP = a.distanceTo(b) / (SLOTS - 1), line = new Group();
    line.position.set(a.x, 0, a.z); line.rotation.y = Math.atan2(a.z - b.z, b.x - a.x); group.add(line); // along the conveyor: x from old to new, z towards the camera
    const turn = line.rotation.y;

    // the candles with their wicks and bars, and the poles of the flags
    const wood = pieces(pebble(), on, (SLOTS + 1) * 4); line.add(wood);

    // soft shadows on the wall, as from the big lamp on the right; the wall bends into the floor and they follow it
    const shade = new InstancedMesh(new PlaneGeometry(2, 2, 1, 10), new ShaderMaterial({ uniforms: { on }, transparent: true, depthWrite: false,
      vertexShader: `varying vec2 u; varying vec3 k; varying float low; void main() { k = instanceMatrix[0].xyz; vec2 size = k.xy + k.z; u = position.xy * size; vec4 q = vec4(instanceMatrix[1].xy + u, .012, 1.);
        float d = .9 - max(.02, q.y); if (d > 0.) q.z += .9 - sqrt(.81 - d * d) + .02 * d; low = smoothstep(.1, .8, q.y); gl_Position = projectionMatrix * modelViewMatrix * q; }`,
      fragmentShader: 'uniform float on; varying vec2 u; varying vec3 k; varying float low; void main() { vec2 d = smoothstep(k.xy + k.z, k.xy - k.z, abs(u)); gl_FragColor = vec4(.015, .04, .17, d.x * d.y * low * .36 * on); }' }), SLOTS + 1);
    shade.frustumCulled = false; group.add(shade);

    // the flags
    const cloth = new PlaneGeometry(1, 1, 8, 2), words = studio.board(1, 1, 512), flags = new InstancedMesh(cloth, new ShaderMaterial({ side: 2, uniforms: { on, map: words.mesh.material.uniforms.map, t: { value: 0 } },
      vertexShader: `uniform float t; varying vec2 u; varying float fold; varying vec3 k; void main() { u = uv; k = instanceMatrix[2].xyz; vec3 size = instanceMatrix[0].xyz, at = instanceMatrix[1].xyz; float x = u.x - (abs(u.y - .5) < .1 ? .16 * u.x : 0.); u.x = x; float wave = sin(x * 5. - t * 1.6 + size.z) * x; fold = cos(x * 5. - t * 1.6 + size.z) * x;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(at + vec3(x * size.x, (u.y - .5) * size.y + wave * .008, wave * .022), 1.); u.y = (u.y + instanceMatrix[0].w) * .5; }`,
      fragmentShader: `${LIT} uniform sampler2D map; varying vec2 u; varying float fold; varying vec3 k; void main() { float ink = texture2D(map, u).r; vec3 c = mix(k * (.93 + .09 * fold), vec3(.045, .11, .27), ink); gl_FragColor = vec4(mix(lit(c), c, .25), 1.); }` }), 8);
    { const { pen: c, canvas: { width: w, height: h } } = words; c.fillStyle = '#000'; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.setTransform(1, 0, 0, .95, 0, 0); c.font = '178px "Studio Rozha"'; c.fillText('Buy', w * .45, h * .27); c.fillText('Sell', w * .45, h * .79); words.fresh() }
    flags.frustumCulled = false; line.add(flags);

    // ---- the market on the conveyor ----
    let market, waiting, clock = 0, low = 0, high = 1;
    const judge = i => { // set the flags of a finished bar by the rule
      const { bars } = market, bar = bars[i];
      if (waiting && i > 7 && bar.close > highest(bars, i - 8, i)) { bar.flag = 'buy'; waiting = false } else if (!waiting && bar.close < lowest(bars, i - 4, i)) { bar.flag = 'sell'; waiting = true }
      bar.since = 0;
    };
    const range = k => { const { bars } = market, n = bars.length; low = mix(low, lowest(bars, n - SLOTS, n), k); high = mix(high, highest(bars, n - SLOTS, n), k) };
    const open = pattern => { // begin with a stretch that already shows both flags
      for (let tries = 0; tries < 40; tries++) {
        market = new Market(pattern); waiting = true;
        for (let i = 0; i < 40; i++) { market.next(); judge(i) }
        const seen = market.bars.slice(-SLOTS + 1, -1).map(bar => bar.flag);
        if (seen.indexOf('sell') >= 0 && seen.indexOf('sell') < seen.indexOf('buy')) break;
      }
      market.bars.forEach(bar => bar.since = 9); range(1); clock = 0;
    };
    const Y = v => LOW + (HIGH - LOW) * (v - low) / Math.max(high - low, .004), lean = Array(SLOTS + 1).fill(0);
    const lamp = { x: 3.3, y: 3.5, z: 4.6 };
    const draw = (hand = -9) => {
      const { bars } = market, n = bars.length, first = n - SLOTS - 1, move = ease(clamp((clock - .02) / .30, 0, 1)), form = clamp((clock - .30) / .52, 0, 1), old = ease(clamp(clock / .30 - .0, 0, 1));
      let flying = 0;
      for (let s = 0; s <= SLOTS; s++) {
        const bar = bars[first + s], fresh = s === SLOTS, gone = s === 0 ? 1 : s === 1 ? ease(clamp((clock - .34) / .64, 0, 1)) : 0, u = fresh ? (SLOTS - 1) * GAP : Math.max(0, s - move) * GAP;
        const k = fresh ? form * 6 : 6, i = Math.min(5, k | 0), close = mix(bar.way[i], bar.way[i + 1], ease(k - i)), top = Y(fresh ? Math.max(close, ...bar.way.slice(0, i + 1)) : bar.high), bottom = Y(fresh ? Math.min(close, ...bar.way.slice(0, i + 1)) : bar.low);
        const rise = fresh ? 1 - ease(clamp((clock - .10) / .26, 0, 1)) : gone, y1 = Y(bar.open), y2 = Y(close), sink = -rise * (top - FOOT + .12), mid = (y1 + y2) / 2 + sink, half = Math.max(.012, Math.abs(y2 - y1) / 2), colour = close >= bar.open ? WHITE : BLUE, wide = GAP * .37;
        lean[s] += ((calm ? 0 : Math.exp(-(((u - hand) / .30) ** 2)) * .20) - lean[s]) * .12;
        const z = lean[s];
        set(wood, s * 4, wide, half, wide, .016, u, mid, z, 0, ...colour, 0); set(wood, s * 4 + 1, .013, (top - bottom) / 2, .013, .013, u, (top + bottom) / 2 + sink, z, 0, ...colour, 0);
        const foot = FOOT - .03, end = Math.max(foot + .01, bottom + sink); set(wood, s * 4 + 2, .0065, (end - foot) / 2, .0065, .006, u, (end + foot) / 2, z, 0, ...STEEL, 0);
        // the shadow: from the lamp through the candle to the wall
        const wx = a.x + (b.x - a.x) * u / ((SLOTS - 1) * GAP), wz = a.z + (b.z - a.z) * u / ((SLOTS - 1) * GAP) + z, t = wz / (lamp.z - wz);
        set(shade, s, wide * (1 + t), half * (1 + t) + .02, .12 + t * .55, 0, wx + (wx - lamp.x) * t, mid + (mid - lamp.y) * t, 0, 0);
        // the flag: buy below the candle, sell above it
        let pole = 0;
        if (bar.flag && !fresh && gone < 1 && flying < 8) {
          const buy = bar.flag === 'buy', up = clamp(bar.since / .7, 0, 1), out = (1 - (1 - up) ** 3 * Math.cos(up * 5)) * clamp(1 - gone * 6, 0, 1), next = s + 1 < SLOTS ? bars[first + s + 1] : bar, clear = buy ? Math.min(bottom, Y(next.low)) - .19 : Math.max(top, Y(next.high)) + .215; // clear of the next candle
          bar.hang = bar.hang === undefined || calm ? clear : mix(bar.hang, clear, .08); const y = bar.hang + sink; pole = buy ? 0 : out * (bar.hang - top + .11);
          if (out > .01) set(flags, flying++, .46 * out, .235, s * 1.7, buy ? 1 : 0, u + .006, y, z + .02, 0, ...(buy ? MINT : AMBER), 0);
        }
        set(wood, s * 4 + 3, .0085, Math.max(.001, pole / 2), .0085, .008, u, top + sink + pole / 2, z, 0, ...STEEL, 0);
      }
      flags.count = flying;
      for (const m of [wood, shade, flags]) m.instanceMatrix.needsUpdate = true;
    };

    // ---- the tower ----
    const at = name => new Vector3(...marks[name]), middle = at('sign'), right = at('sign right'), yaw = Math.atan2(middle.z - right.z, right.x - middle.x);
    // the sign is a card in two halves; one flap turns over and brings the next name. Two names are kept in one picture
    const paper = studio.board(1, 1, 1024), SW = .95, SH = .195; paper.canvas.height = 840;
    const card = new BufferGeometry(), corner = [], half = [];
    [[0, 1], [1, 0], [2, 1], [3, 0]].forEach(([part]) => { for (const [x, y] of [[-.5, 0], [.5, 0], [.5, 1], [-.5, 0], [.5, 1], [-.5, 1]]) { corner.push(x, y, 0); half.push(part) } });
    card.setAttribute('position', new BufferAttribute(new Float32Array(corner), 3)); card.setAttribute('part', new BufferAttribute(new Float32Array(half), 1));
    const sign = new Mesh(card, new ShaderMaterial({ side: 2, uniforms: { on, map: paper.mesh.material.uniforms.map, flip: { value: 0 }, page: { value: 0 } },
      vertexShader: `attribute float part; uniform float flip, page; varying vec2 u; varying float shade;
        void main() { float top = part == 0. || part == 2. ? 1. : -1., which = part == 0. || part == 3. ? 1. - page : page, y = position.y * ${SH.toFixed(3)} + .004, z = 0.; shade = 1.;
          if (part >= 2.) { float a = flip * 3.14159; bool seen = part == 2. ? flip < .5 : flip >= .5; if (part == 3.) a -= 3.14159; z = abs(sin(a)) * y + .003; y *= cos(a) * top; shade = 1. - .45 * abs(sin(a)) * (part == 2. ? 1. : .35); if (!seen) y = z = 0.; }
          else y *= top;
          u = vec2(position.x + .5, (which + .5 + .5 * top * position.y) * .5); gl_Position = projectionMatrix * modelViewMatrix * vec4(position.x * ${SW.toFixed(3)}, y, z, 1.); }`,
      fragmentShader: `${LIT} uniform sampler2D map; varying vec2 u; varying float shade; void main() { vec3 c = texture2D(map, u).rgb * shade * (.93 + .06 * u.x); gl_FragColor = vec4(lit(c), 1.); }` }));
    sign.position.copy(middle); sign.rotation.y = yaw; sign.frustumCulled = false; group.add(sign);
    let turning = -1;
    const write = (page, text, colour = '#f1f4f8') => {
      const { pen: c, canvas: { width: w, height: h } } = paper, lines = text.split('\n'), y = (1 - page) * h / 2; c.setTransform(1, 0, 0, 1, 0, y); c.fillStyle = colour; c.fillRect(0, 0, w, h / 2); c.fillStyle = '#0b1c44'; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
      let size = lines.length > 1 ? 186 : 236; c.font = `${size}px "Studio Rozha"`; size = Math.min(size, size * (w - 90) / Math.max(...lines.map(l => c.measureText(l).width))); c.font = `${size}px "Studio Rozha"`;
      if (lines.length > 1) { c.fillText(lines[0], w / 2, h * .125 + size * .27); c.fillText(lines[1], w / 2, h * .375 + size * .25) } else c.fillText(lines[0], w / 2, h * .25 + size * .31);
      paper.fresh();
    };
    const say = (text, colour) => { const page = sign.material.uniforms.page.value; write(1 - page, text, colour); if (calm) sign.material.uniforms.page.value = 1 - page; else turning = 0 };
    // the lamps: glass, and a soft light around it
    const glass = new SphereGeometry(1, 18, 6, 0, Math.PI * 2, 0, 1.15); glass.translate(0, -Math.cos(1.15), 0); glass.rotateX(Math.PI / 2); glass.scale(1 / Math.sin(1.15), 1 / Math.sin(1.15), 1); glass.rotateY(yaw);
    const spots = [...Array(13).keys()].map(i => at('lamp' + i)).concat(at('stopped')), size = i => i === 13 ? .060 : .048;
    const lens = new InstancedMesh(glass, new ShaderMaterial({ uniforms: { on },
      vertexShader: 'varying vec3 n, k; varying float power; void main() { n = normal; k = instanceMatrix[2].xyz; power = instanceMatrix[1].w; gl_Position = projectionMatrix * modelViewMatrix * vec4(instanceMatrix[1].xyz + position * instanceMatrix[0].x, 1.); }',
      fragmentShader: `${LIT} varying vec3 n, k; varying float power; void main() { vec3 m = normalize(n); float face = max(0., m.z), shine = pow(max(0., dot(m, normalize(vec3(.35, .55, .76)))), 40.); vec3 dark = vec3(.10, .15, .28) * (.55 + .6 * m.y) + shine * .5, bright = mix(k * .92, mix(k, vec3(1.), .62), smoothstep(.55, 1., face));
        gl_FragColor = vec4(mix(lit(dark), bright, power), 1.); }` }), 14);
    const halo = new InstancedMesh(new PlaneGeometry(2, 2).rotateY(yaw), new ShaderMaterial({ transparent: true, depthWrite: false, blending: 2,
      vertexShader: 'varying vec2 u; varying vec3 k; void main() { u = uv * 2. - 1.; k = instanceMatrix[2].xyz * instanceMatrix[1].w; gl_Position = projectionMatrix * modelViewMatrix * vec4(instanceMatrix[1].xyz + position * instanceMatrix[0].x, 1.); }',
      fragmentShader: 'varying vec2 u; varying vec3 k; void main() { float d = max(0., 1. - length(u)); gl_FragColor = vec4(k * d * d * .55, 1.); }' }), 14);
    const lamps = spots.map(() => ({ power: 0, want: 0, colour: [...MINT] }));
    const shine = dt => {
      lamps.forEach((l, i) => { l.power += (l.want - l.power) * (calm ? 1 : 1 - Math.exp(-dt * (l.want > l.power ? 16 : 7))); const p = spots[i]; set(lens, i, size(i), 0, 0, 0, p.x, p.y, p.z, l.power, ...l.colour, 0); set(halo, i, size(i) * 4.2, 0, 0, 0, p.x, p.y, p.z + .045, l.power, ...l.colour, 0) });
      lens.instanceMatrix.needsUpdate = halo.instanceMatrix.needsUpdate = true;
    };
    const light = (i, colour, power = 1) => { if (power) lamps[i].colour = colour; lamps[i].want = power }, dark = () => lamps.forEach(l => l.want = 0);
    for (const m of [lens, halo]) { m.frustumCulled = false; group.add(m) }

    // ---- the lever ----
    const pivot = at('lever'), ex = at('lever x').sub(pivot), ey = at('lever y').sub(pivot), ez = new Vector3().crossVectors(ex, ey), stand = new Group(), arm = new Group();
    stand.applyMatrix4(new Matrix4().makeBasis(ex, ey, ez).setPosition(pivot)); stand.add(arm); group.add(stand);
    const bar = new Mesh(new CylinderGeometry(.014, .018, .40, 12), solid('#a9b0ba', on)), knob = new Mesh(new SphereGeometry(.042, 20, 14), solid('#b98f5c', on)); bar.position.set(0, .20, .018); bar.rotation.x = .085; knob.position.set(0, .445, .038); knob.scale.set(1, 1.6, 1); arm.add(bar, knob);
    let pattern = true, swing = 1;
    const SWING = 34 * Math.PI / 180;

    // ---- the story on the tower ---- one strategy after another, unless the lever has just been moved
    let turn_ = 0, story = 0, test = null, share = 0, verdict = null, last = 0;
    const tell = dt => {
      const was = story; story += dt;
      const now = s => was < s && story >= s;
      if (test) { // the market was changed: 250 days and 2,000 redraws, a little in every frame
        for (const end = performance.now() + .35; performance.now() < end && !test.done;) { const r = test.next(); if (r.done) { test.done = true; verdict = r.value } else share = r.value }
        light(2, AMBER, .55 + .45 * Math.cos(story * 7));
        if (test.done && story > 2.6) { say(verdict ? 'Real\nedge' : 'Just\nluck', verdict ? '#a5e6c3' : '#ffcf95'); light(2, verdict ? MINT : AMBER, verdict ? 1 : 0); test = null; story = 100 }
        return;
      }
      if (story >= 100) { if (story > 105.5) { story = 0; dark() } return }
      if (now(.05)) { dark(); say(STRATEGIES[turn_]) }
      for (let i = 0; i < 13; i++) { const s = 1.2 + i * .27; if (now(s)) light(i, AMBER); if (now(s + .25)) PASSED.includes(i) ? light(i, MINT) : light(i, AMBER, 0) }
      if (now(5.0)) light(13, RED);
      if (story > 8.4) { story = 0; turn_ = (turn_ + 1) % STRATEGIES.length }
    };

    open(pattern); write(0, STRATEGIES[0]); draw(); shine(0); arm.rotation.z = SWING;
    if (calm) { PASSED.forEach(i => light(i, MINT)); light(13, RED); shine(1) } else turn_ = 0;

    // where along the conveyor is the pointer?
    const p1 = new Vector3(), p2 = new Vector3(), pointer = { x: 0, y: 0, at: -9 };
    const hand = () => {
      if (performance.now() - pointer.at > 2500) return -9;
      p1.set(a.x, 1.6, a.z).applyMatrix4(group.matrixWorld).project(studio.camera); p2.set(b.x, 1.6, b.z).applyMatrix4(group.matrixWorld).project(studio.camera);
      return clamp((pointer.x - p1.x) / (p2.x - p1.x), -.3, 1.3) * GAP * (SLOTS - 1);
    };
    return {
      step(t, dt) {
        if (calm) return;
        if (t - last > 1) story = 0; // just arrived
        last = t; clock += dt / BEAT;
        if (clock >= 1) { clock -= 1; judge(market.bars.length - 1); market.next(); if (market.bars.length > 60) market.bars.splice(0, 20) }
        for (const bar of market.bars) if (bar.flag) bar.since += dt;
        range(1 - Math.exp(-dt * 1.7)); draw(hand()); flags.material.uniforms.t.value = t;
        tell(dt); shine(dt);
        if (turning >= 0) { turning = Math.min(1, turning + dt / .55); const { flip, page } = sign.material.uniforms; flip.value = turning * turning * (3 - 2 * turning); if (turning === 1) { page.value = 1 - page.value; flip.value = 0; turning = -1 } }
        swing += ((pattern ? 1 : -1) - swing) * (1 - Math.exp(-dt * 9)); arm.rotation.z = SWING * swing;
      },
      point(x, y) { Object.assign(pointer, { x, y, at: performance.now() }) },
      act(name) {
        if (name !== 'click') return;
        pattern = !pattern;
        if (calm) { open(pattern); draw(); arm.rotation.z = pattern ? SWING : -SWING; let r; const all = examine(pattern); while (!(r = all.next()).done); dark(); light(2, MINT, r.value ? 1 : 0); shine(1); say(r.value ? 'Real\nedge' : 'Just\nluck', r.value ? '#a5e6c3' : '#ffcf95'); return }
        market.pattern = pattern; market.drift = 0; dark(); test = examine(pattern); story = 0; say('Testing\n250 days');
      },
    };
  },
};
