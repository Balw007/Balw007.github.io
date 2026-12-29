/* Smart Roster: a planning board with a tag for every day of work. When somebody needs a day off, a small carriage
   looks for a colleague who is free on that day, tests the exchange and hangs the tags so that nobody works more than before. */
import { Group, Mesh, InstancedMesh, InstancedBufferAttribute, BufferGeometry, BufferAttribute, BoxGeometry, CylinderGeometry, PlaneGeometry, ShaderMaterial, Matrix4, Vector3, Color, AdditiveBlending, NoColorSpace } from './three.js';
import { clamp, mix, calm } from './studio.js';

// the measures of the board in metres, the same as in the Blender file; 0, 0 is the middle of its lower edge
const ROWS = 12, DAYS = 14, GAP_X = .205, GAP_Y = .168, TEAM = .036, LEFT = -1.1075, TOP = 2.245, LEDGE = -.018, RAILS = [.105, 2.575], PARK = 1.79;
const TAG = [.166, .124, .026], HOOK = .03, NEAR = .10;       // size of a tag; its hook above the middle; how far a tag stands off when it is carried
const FREE = ['AABBCCABBCCAAB', 'CCAABBCCCAABBC', 'BCCAABBCAAABCC', 'ABBCCAABBCAACC']; // for every team and day: who of the three is free
const colour = c => new Color().setStyle(c, NoColorSpace), soft = t => t * t * (3 - 2 * t);
const COLOURS = ['#f3f4f6', '#a3c8f0', '#3a6bd4', '#d9ab70'].map(colour), RED = colour('#ff6a5c'), AMBER = colour('#ffb45c'), MINT = colour('#8fe3b4'), WARM = colour('#ffe3bd');
const placeX = day => LEFT + day * GAP_X, placeY = row => TOP + HOOK - row * GAP_Y - Math.floor(row / 3) * TEAM;

const LIT = 'uniform float on; vec3 lit(vec3 c) { return mix(vec3(.30, .40, .62) * dot(c, vec3(.3, .55, .15)) * .34, c, on); }';
const MOVE = '\n#ifdef USE_INSTANCING\n mat4 m = instanceMatrix;\n #else\n mat4 m = mat4(1.);\n #endif\n';
/* enamel with soft light from the upper right; a tag takes the brightness of the board at its place, which was worked out beforehand */
const enamel = (on, board) => new ShaderMaterial({
  uniforms: { on, board: { value: board } }, defines: board ? { BOARD: 1 } : {},
  vertexShader: `attribute vec3 tint; varying vec3 n, k; varying vec2 q, p; void main() { ${MOVE} vec4 w = m * vec4(position, 1.); n = mat3(m) * normal; k = tint; q = position.xy; p = w.xy; gl_Position = projectionMatrix * modelViewMatrix * w; }`,
  fragmentShader: `${LIT} uniform sampler2D board; varying vec3 n, k; varying vec2 q, p; void main() { vec3 m = normalize(n);
    float light = .30 + .22 * (.5 + .5 * m.y) + .74 * max(0., dot(m, vec3(.348, .497, .795))), hole = 0.;
    #ifdef BOARD
      light *= mix(1., dot(texture2D(board, vec2(p.x / 3.84 + .5, (p.y - .03) / 2.6), 2.5).rgb, vec3(1.29)), .85); hole = smoothstep(.0115, .0085, length(q));
    #endif
    gl_FragColor = vec4(lit(min(vec3(1.), k * light) * (1. - .7 * hole)), 1.); }`,
});
/* a soft shadow on the board, or the light of an empty place; 'soft' holds how wide the edge is and how strong */
const flat = (on, body, more) => new ShaderMaterial({
  uniforms: { on }, transparent: true, depthWrite: false, ...more,
  vertexShader: `attribute vec3 tint; attribute vec2 blur; varying vec3 k; varying vec2 p, b; void main() { ${MOVE} k = tint; b = blur; p = position.xy * (vec2(${TAG[0]}, ${TAG[1]}) + 2. * b.x); gl_Position = projectionMatrix * modelViewMatrix * m * vec4(p, 0., 1.); }`,
  fragmentShader: `uniform float on; varying vec3 k; varying vec2 p, b;
    float edge(vec2 q) { vec2 d = abs(q) - vec2(${TAG[0] / 2 - .02}, ${TAG[1] / 2 - .02}); return length(max(d, 0.)) + min(max(d.x, d.y), 0.) - .02; }
    void main() { float d = edge(p); ${body} }`,
});

/* a tag with round corners and a soft front edge; its hook is at 0, 0 */
function tagShape([w, h, t], r = .02, steps = 3) {
  const ring = [], p = [], n = [], index = [];
  for (let q = 0; q < 4; q++) for (let i = 0; i <= steps; i++) { const a = (q + i / steps) * Math.PI / 2, c = Math.cos(a), s = Math.sin(a); ring.push([(q % 3 ? -1 : 1) * (w / 2 - r) + r * c, (q < 2 ? 1 : -1) * (h / 2 - r) + r * s - HOOK, c, s]) }
  const k = ring.length, layer = (z, less, flat) => ring.forEach(([x, y, c, s]) => { p.push(x - c * less, y - s * less, z); n.push(c * (1 - flat), s * (1 - flat), flat) });
  layer(.012, 0, 0); layer(.012 + t - .007, 0, .15); layer(.012 + t, .006, .55); layer(.012 + t, .006, 1);
  for (let l = 0; l < 2; l++) for (let i = 0; i < k; i++) { const a = l * k + i, b = l * k + (i + 1) % k; index.push(a, b, b + k, a, b + k, a + k) }
  for (let i = 1; i < k - 1; i++) index.push(3 * k, 3 * k + i, 3 * k + i + 1);
  return shape(p, n, index);
}
function shape(p, n, index, tint) {
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(n), 3));
  if (tint) g.setAttribute('tint', new BufferAttribute(new Float32Array(tint), 3));
  g.setIndex(index); return g;
}
/* several simple shapes in one piece: [shape, colour, x, y, z] */
function piece(parts) {
  const p = [], n = [], k = [], index = [];
  for (const [g, c, x, y, z] of parts) {
    const { position: P, normal: N } = g.attributes, first = p.length / 3, { r, g: green, b } = colour(c);
    for (let i = 0; i < P.count; i++) { p.push(P.getX(i) + x, P.getY(i) + y, P.getZ(i) + z); n.push(N.getX(i), N.getY(i), N.getZ(i)); k.push(r, green, b) }
    for (const i of g.index.array) index.push(first + i);
  }
  return shape(p, n, index, k);
}
const box = (w, h, d) => new BoxGeometry(w, h, d);

export default {
  id: 'roster', file: 'roster.bin',
  shot: { pos: [-.24, 1.72, 7.5], look: [-.15, 1.52, 0], fov: 33.5, need: 6.4, tall: { pos: [1.0, 1.72, 7.4], look: [1.13, 1.62, 0], fov: 40, need: 4.4 } },
  build({ group, on, marks, parts, studio }) {
    // everything that moves lives in the measures of the board
    const at = name => new Vector3(...marks[name]), zero = at('board'), right = at('board right').sub(zero), up = at('board up').sub(zero), board = new Group();
    board.matrixAutoUpdate = false; board.matrix.makeBasis(right, up, new Vector3().crossVectors(right, up).divideScalar(right.length())).setPosition(zero); group.add(board);

    // the tags: hangs[row][day] is the tag at that place
    const tags = [], hangs = Array.from({ length: ROWS }, () => Array(DAYS).fill(null));
    for (let row = 0; row < ROWS; row++) for (let day = 0; day < DAYS; day++) if (FREE[Math.floor(row / 3)][day] !== 'ABC'[row % 3])
      tags.push(hangs[row][day] = { row, day, tint: COLOURS[Math.floor(row / 3)], x: placeX(day), y: placeY(row), z: 0, turn: 0, spin: 0, rest: (Math.random() - .5) * .045, lift: 0, joy: 0 });

    const N = tags.length, many = (g, m, n) => { const o = new InstancedMesh(g, m, n); o.frustumCulled = false; board.add(o); return o };
    const extra = (g, name, n, width) => (g.setAttribute(name, new InstancedBufferAttribute(new Float32Array(n * width), width)), g);
    const shade = many(extra(extra(new PlaneGeometry(1, 1), 'tint', N, 3), 'blur', N, 2), flat(on, 'gl_FragColor = vec4(.02, .035, .09, smoothstep(b.x, -b.x, d) * b.y * on);'), N); shade.renderOrder = 1;
    const lights = many(extra(extra(new PlaneGeometry(1, 1), 'tint', 8, 3), 'blur', 8, 2), flat(on, 'float inside = step(d, 0.); gl_FragColor = vec4(k * b.y * on * (exp(-abs(d) * 230.) + mix(exp(-d * 24.) * .5, exp(d * 26.) * .62, inside)) * smoothstep(b.x, b.x * .3, d), 1.);', { blending: AdditiveBlending }), 8); lights.renderOrder = 2;
    const bodies = many(extra(tagShape(TAG), 'tint', N, 3), enamel(on, parts.board.material.uniforms.map.value), N);

    // the carriage on its two rods, and their shadow
    const rod = new CylinderGeometry(.008, .008, RAILS[1] - RAILS[0], 10), paint = enamel(on), black = '#1b1e25', white = '#eef1f3';
    const rods = new Mesh(piece([...[-1, 1].map(s => [rod, white, s * GAP_X / 2, (RAILS[0] + RAILS[1]) / 2, .15]), ...RAILS.map(y => [box(.27, .06, .12), black, 0, y, .105])]), paint);
    const carriage = new Mesh(piece([...[-1, 1].flatMap(s => [[box(.034, .216, .05), white, s * GAP_X / 2, 0, .15], [box(.24, .03, .04), white, 0, s * .093, .15]]), [box(.13, .055, .055), black, 0, .132, .15]]), paint);
    const below = new Mesh(new PlaneGeometry(.60, 2.62), new ShaderMaterial({
      uniforms: { on, high: { value: 0 } }, transparent: true, depthWrite: false, vertexShader: 'varying vec2 p; void main() { p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `uniform float on, high; varying vec2 p; void main() { float a = abs(p.x) - ${GAP_X / 2}, rod = exp(-a * a * 1800.); vec2 q = abs(p - vec2(0., high)) - vec2(.10, .09); float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.), ring = exp(-d * d * 1100.); gl_FragColor = vec4(.02, .035, .09, max(rod * .30, ring * .55) * on * smoothstep(1.31, 1.2, abs(p.y))); }`,
    })); below.position.set(0, 1.33, .003); below.renderOrder = 1;
    const lamp = studio.glow('#ffe3bd', .26); lamp.position.set(0, .132, .185);
    carriage.add(lamp); board.add(below, rods, carriage);
    const halos = ['lamp0', 'lamp1', 'lamp2'].map(name => { const halo = studio.glow('#ffe3bd', 1.1); halo.position.copy(at(name)); halo.material.uniforms.power.value = 0; group.add(halo); return halo });
    const hand = { x: PARK, y: 1.9, tag: null, power: .3, colour: WARM };
    const signal = (colour, power) => Object.assign(hand, { colour, power });

    // the clock shows the time of the visitor
    const hands = new InstancedMesh(extra(box(1, 1, .006), 'tint', 3, 3), paint, 3), M = new Matrix4(), T = new Matrix4(); hands.position.set(...marks.clock); hands.frustumCulled = false; group.add(hands);
    [black, black, '#2c5cbd'].forEach((c, i) => colour(c).toArray(hands.geometry.attributes.tint.array, i * 3));
    let second = -1;
    const tell = () => {
      const now = new Date(), s = now.getSeconds(), m = now.getMinutes() + s / 60;
      if (s === second) return;
      second = s;
      [[(now.getHours() + m / 60) / 12, .024, .15, .035], [m / 60, .016, .23, .05], [s / 60, .006, .24, .07]].forEach(([part, w, l, back], i) => hands.setMatrixAt(i, M.makeRotationZ(-part * 2 * Math.PI).multiply(T.makeScale(w, l + back, 1).setPosition(0, (l - back) / 2, i * .006))));
      hands.instanceMatrix.needsUpdate = true;
    };

    // somebody needs a day off: the tag leaves its hook and falls on the ledge
    const gaps = [], waiting = [];
    const take = tag => {
      if (!tag || tag.busy || waiting.length > 5) return;
      hangs[tag.row][tag.day] = null; tag.busy = true; tag.fall = { x: (Math.random() - .5) * .5, y: .75, out: .15 + Math.random() * .05 };
      const gap = { row: tag.row, day: tag.day, tag, age: 0, done: 0 }; gaps.push(gap); waiting.push(gap);
    };
    /* the same number of days for everybody: a colleague of the team who is free on that day takes it over,
       and gets it back on a day when the first one is free */
    const colleagues = ({ row, day }) => {
      const first = row - row % 3, yes = [], no = [];
      for (let r = first; r < first + 3; r++) if (r !== row) for (let d = 0; d < DAYS; d++) { const tag = hangs[r][d]; if (tag && !tag.busy) (!hangs[r][day] && !hangs[row][d] && !waiting.some(g => g.row === row && g.day === d) ? yes : no).push(tag) }
      const near = list => list.sort((a, b) => Math.abs(a.day - day) - Math.abs(b.day - day))[Math.floor(Math.random() * Math.min(3, list.length))];
      return { yes: near(yes), no: Math.random() < .5 && near(no) };
    };

    /* the movements, one after another; every yield waits for the next picture and gets the time that has passed */
    const hurry = () => waiting.length > 1 ? 1.6 : 1;
    function* during(seconds, go) { for (let t = 0; t < 1;) { t = Math.min(1, t + (yield) / seconds * hurry()); go(soft(t)) } }
    const wait = seconds => during(seconds, () => {});
    function* ride(x, y) { const from = { ...hand }; yield* during(.34 + Math.hypot(x - from.x, y - from.y) * .62, t => { hand.x = mix(from.x, x, t); hand.y = mix(from.y, y, t) }) }
    function* grip(tag) { const { x, y, z, turn } = tag; tag.fall = null; tag.busy = true; yield* during(.34, t => { tag.x = mix(x, hand.x, t); tag.y = mix(y, hand.y + HOOK, t); tag.z = mix(z, NEAR, t); tag.turn = turn * (1 - t) }); hand.tag = tag }
    function* hang(tag, row, day) { hand.tag = null; const z = tag.z; yield* during(.22, t => tag.z = z * (1 - t)); Object.assign(tag, { row, day, busy: false, spin: (Math.random() < .5 ? -1 : 1) * 1.6 }); hangs[row][day] = tag }
    const over = ({ row, day }) => ride(placeX(day), placeY(row) - HOOK);
    function* test(tag, good) {
      tag.busy = true; signal(AMBER, 1); yield* during(.5, t => tag.z = .05 * t); yield* wait(.45); signal(good ? MINT : RED, 1); yield* wait(good ? .25 : .5);
      if (!good) { yield* during(.25, t => tag.z = .05 * (1 - t)); tag.spin = 1.4; tag.busy = false; signal(AMBER, .5) }
    }
    function* repair(gap) {
      yield* wait(1);
      const { yes, no } = colleagues(gap);
      if (yes) {
        const { row, day } = yes; yes.busy = true;
        if (no) { no.busy = true; yield* over(no); yield* test(no, false) }
        yield* over(yes); yield* test(yes, true); hangs[row][day] = null; yield* grip(yes);
        yield* over(gap); yield* hang(yes, gap.row, gap.day); yes.joy = 1.7; gap.done = 1.9; yield* wait(.8); signal(WARM, .3);
        yield* ride(gap.tag.x, .24); yield* grip(gap.tag); yield* over({ row, day }); yield* hang(gap.tag, row, day);
      } else { // nobody can help now: the tag goes back to its own place
        yield* ride(gap.tag.x, .24); yield* grip(gap.tag); yield* over(gap); yield* hang(gap.tag, gap.row, gap.day); gap.done = 1.9;
      }
      waiting.shift();
      if (!waiting.length) yield* ride(PARK, 1.9);
    }

    // where the pointer touches the board
    const touch = { x: 9, y: 9, age: 9 }, back = new Matrix4(), from = new Vector3(), way = new Vector3();
    const find = () => {
      board.updateWorldMatrix(true, false); back.copy(board.matrixWorld).invert(); studio.ray.setFromCamera(touch.screen, studio.camera);
      from.copy(studio.ray.ray.origin).applyMatrix4(back); way.copy(studio.ray.ray.direction).transformDirection(back);
      const far = (.03 - from.z) / way.z; touch.x = from.x + way.x * far; touch.y = from.y + way.y * far;
    };
    const any = () => { const free = tags.filter(t => !t.busy); return free[Math.floor(Math.random() * free.length)] };

    const draw = () => {
      tags.forEach((tag, i) => {
        const high = tag.z + tag.lift, blur = .012 + high * .30, { r, g, b } = tag.tint, j = Math.min(1, tag.joy) * .85;
        bodies.setMatrixAt(i, M.makeRotationZ(tag.turn + (tag.busy ? 0 : tag.rest)).setPosition(tag.x, tag.y, high));
        shade.setMatrixAt(i, M.setPosition(tag.x - .012 - high * .30, tag.y - HOOK - .014 - high * .42, .002));
        bodies.geometry.attributes.tint.setXYZ(i, mix(r, MINT.r, j), mix(g, MINT.g, j), mix(b, MINT.b, j)); shade.geometry.attributes.blur.setXY(i, blur, .62 / (1 + high * 7));
      });
      gaps.forEach((gap, i) => {
        const c = gap.done ? MINT : RED, power = gap.done ? Math.min(1, gap.done) : Math.min(1, gap.age * 3) * (.80 + .30 * Math.cos(gap.age * 5.2));
        lights.setMatrixAt(i, M.makeTranslation(placeX(gap.day), placeY(gap.row) - HOOK, .004)); lights.geometry.attributes.tint.setXYZ(i, c.r, c.g, c.b); lights.geometry.attributes.blur.setXY(i, .13, power);
      });
      lights.count = gaps.length;
      for (const o of [bodies, shade, lights]) { o.instanceMatrix.needsUpdate = true; for (const a of ['tint', 'blur']) if (o.geometry.attributes[a]) o.geometry.attributes[a].needsUpdate = true }
      rods.position.x = carriage.position.x = hand.x; below.position.x = hand.x - .05; carriage.position.y = hand.y; below.material.uniforms.high.value = hand.y - 1.33 - .06;
      lamp.material.uniforms.colour.value.copy(hand.colour); lamp.material.uniforms.power.value = mix(lamp.material.uniforms.power.value, hand.power * 1.5, .25);
    };
    let job = null, rest = 1.6, was = PARK;
    tell(); draw();

    return {
      point(x, y) { touch.screen = { x, y }; touch.age = 0 },
      act() { if (touch.screen) find(); take(touch.screen && touch.age < 4 && tags.filter(t => !t.busy && Math.hypot(t.x - touch.x, t.y - HOOK - touch.y) < .16).sort((a, b) => Math.hypot(a.x - touch.x, a.y - HOOK - touch.y) - Math.hypot(b.x - touch.x, b.y - HOOK - touch.y))[0] || any()) },
      step(t, dt, focus) {
        tell();
        for (const halo of halos) halo.material.uniforms.power.value = .34 * focus;
        if (!job && !waiting.length && !calm && (rest -= dt) < 0) take(any());
        if (!job && waiting.length) { job = repair(waiting[0]); job.next() }
        if (job?.next(dt).done) { job = null; rest = 2.5 + Math.random() * 3 }
        touch.age += dt; if (touch.age < 3) find();
        const push = (hand.x - was) / Math.max(dt, .004); was = hand.x;
        for (const tag of tags) {
          const f = tag.fall, near = touch.age < 3 && !tag.busy ? clamp(1 - Math.hypot(tag.x - touch.x, tag.y - HOOK - touch.y) / .30, 0, 1) : 0;
          tag.lift += (soft(near) * .05 - tag.lift) * Math.min(1, dt * 9); tag.joy = Math.max(0, tag.joy - dt * .9);
          if (f) { // off the hook, down, and one small jump on the ledge
            tag.z += (f.out - tag.z) * Math.min(1, dt * 14); f.y -= 7 * dt; tag.y += f.y * dt; tag.x = clamp(tag.x + f.x * dt, -1.8, 1.8); tag.turn += f.x * dt * 1.2;
            if (tag.y < LEDGE + .092) { tag.y = LEDGE + .092; f.x *= .4; f.y = f.y < -1 ? -f.y * .22 : 0; tag.turn *= .5 }
          } else if (tag === hand.tag) { tag.x = hand.x; tag.y = hand.y + HOOK; tag.turn += (clamp(push * -.10, -.14, .14) - tag.turn) * Math.min(1, dt * 8) }
          else if (!tag.busy) { tag.spin += (-90 * tag.turn - 3.2 * tag.spin) * dt; tag.turn += tag.spin * dt }
        }
        for (const gap of gaps) { gap.age += dt; if (gap.done) gap.done -= dt * .7 }
        for (let i = gaps.length; i--;) if (gaps[i].done < 0) gaps.splice(i, 1);
        draw();
      },
    };
  },
};
