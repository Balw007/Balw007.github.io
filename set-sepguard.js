/* SepGuard: four measurements from intensive care as tubes along a round wall. They arrive with gaps and odd values; a carriage runs over them and
   repairs each one in its own way. The dial shows what that is worth for the same model: ROC-AUC .72 before and .82 after. */
import { BufferAttribute, BufferGeometry, CylinderGeometry, DataTexture, Group, InstancedMesh, Matrix4, Mesh, ShaderMaterial, Vector3 } from './three.js';
import { solid, clamp, calm } from './studio.js';

const WHITE = [.95, .96, .975], DARK = [.21, .16, .26], STEEL = [.56, .59, .64], BLACK = [.10, .10, .12], MINT = [.62, .93, .77], AMBER = [1, .72, .38];
const CELLS = 512, END = .14;   // points that are kept of every line; how near the carriage comes to the posts

/* ---- the measurements ---- the height of a line at a place along it, in metres */
const around = (x, p) => ((x % p) + p) % p, bump = (x, at, wide, high) => high * Math.exp(-(((x - at) / wide) ** 2));
const CURVES = [
  x => { const p = around(x, .66); return bump(p, .13, .040, .035) + bump(p, .265, .034, .235) - bump(p, .345, .034, .075) + bump(p, .50, .055, .062) - .02 },
  x => { const p = around(x + .1, .66); return .2475 * (1 - Math.exp(-p / .035)) * Math.exp(-p / .30) + bump(p, .33, .04, .035) - .10 + .0274 * Math.exp(-p / .035) },
  x => .115 * Math.sin(x * 4.1 + .6) + .02 * Math.sin(x * 9.3),
  x => .060 * Math.sin(x * 1.9 + 2) + .022 * Math.sin(x * 5.3 + 1),
];

/* ---- materials and shapes ---- */
const LIT = 'uniform float on; vec3 lit(vec3 c) { return mix(vec3(.30, .40, .62) * dot(c, vec3(.3, .55, .15)) * .34, c, on); }';
/* boxes with round edges in one go. The numbers of a box: half its size and the radius of its edges, its place and its own light, its colour */
function boxes(on, count) {
  const position = [], side = [], index = [], turn = i => [Math.tan((i < 3 ? i / 2 - 1 : (i - 3) / 2) * Math.PI / 4), i < 3 ? -1 : 1], g = new BufferGeometry();
  for (let axis = 0; axis < 3; axis++) for (const s of [-1, 1]) {
    const start = position.length / 3, u = (axis + 1) % 3, v = (axis + 2) % 3;
    for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
      const [a, x] = turn(i), [b, y] = turn(j), p = [0, 0, 0], q = [0, 0, 0], l = Math.hypot(1, a, b);
      p[axis] = s / l; p[u] = a / l; p[v] = b / l; q[axis] = s; q[u] = x; q[v] = y; position.push(...p); side.push(...q);
      if (i && j) { const c = start + i * 6 + j; index.push(...(s > 0 ? [c - 7, c - 1, c, c - 7, c, c - 6] : [c, c - 1, c - 7, c - 6, c, c - 7])) }
    }
  }
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3)); g.setAttribute('side', new BufferAttribute(new Float32Array(side), 3)); g.setIndex(index);
  const mesh = new InstancedMesh(g, new ShaderMaterial({ uniforms: { on },
    vertexShader: `attribute vec3 side; varying vec3 n, k; varying float glow;
      void main() { vec3 h = instanceMatrix[0].xyz; float r = min(instanceMatrix[0].w, min(h.x, min(h.y, h.z))); n = position; k = instanceMatrix[2].xyz; glow = instanceMatrix[1].w;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(instanceMatrix[1].xyz + side * (h - r) + position * r, 1.); }`,
    fragmentShader: `${LIT} varying vec3 n, k; varying float glow;
      void main() { vec3 m = normalize(n), light = vec3(1., .96, .92) * .66 * max(0., dot(m, normalize(vec3(.42, .46, .78)))) + vec3(.90, .86, 1.) * (.34 + .13 * m.y) + vec3(.34, .22, .42) * .3 * (.5 - .5 * m.y);
        gl_FragColor = vec4(mix(lit(k * light), k, glow), 1.); }`,
  }), count);
  mesh.frustumCulled = false;
  return mesh;
}
const put = (mesh, i, ...numbers) => mesh.instanceMatrix.array.set(numbers, i * 16);
/* a net over the four lines: the way along the line (0 to 1), the way across it, the number of the line */
function net(long, wide, across) {
  const position = [], index = [], g = new BufferGeometry();
  for (let line = 0; line < 4; line++) for (let i = 0; i <= long; i++) for (let k = 0; k <= wide; k++) {
    position.push(i / long, across(k / wide), line);
    if (i && k) { const c = position.length / 3 - 1, w = wide + 1; index.push(c - w - 1, c - 1, c, c - w - 1, c, c - w) }
  }
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3)); g.setIndex(index);
  return g;
}
/* the lines are kept in a small picture: whole height, height as it arrives, is it there, is it odd */
const READ = `uniform highp sampler2D data; uniform float flow, cut, far, radius, from, cell, lines[4]; uniform vec3 middle;
  vec4 one(float i, int j) { return texelFetch(data, ivec2(int(mod(i, ${CELLS}.)), j), 0); }
  vec4 read(float x, int j) { float i = x / cell, f = floor(i); return mix(one(f, j), one(f + 1., j), i - f); }`;

export default {
  id: 'sepguard', file: 'sepguard.bin',
  shot: { pos: [.30, 1.72, 7.5], look: [.30, 1.50, 0], fov: 34, need: 7.7, tall: { pos: [-.50, 1.70, 7.4], look: [-.60, 1.52, 0], fov: 40, need: 3.85 } },
  async build({ group, on, marks, studio }) {
    await new FontFace('Studio Rozha', 'url(rozha.woff2)').load().then(face => document.fonts.add(face), () => {});
    const at = name => new Vector3(...marks[name]), middle = at('middle'), angle = p => Math.atan2(p.x - middle.x, middle.z - p.z), first = at('tube from');
    const from = angle(first), radius = Math.hypot(first.x - middle.x, first.z - middle.z), L = (angle(at('tube to')) - from) * radius, STEP = 2 * L / CELLS, heights = [0, 1, 2, 3].map(j => marks['line' + j][1]);

    // ---- the tubes, and their soft shadows on the wall ----
    const data = new Float32Array(CELLS * 16), picture = new DataTexture(data, CELLS, 4, 1023, 1015); // four decimal numbers for every point
    const shared = { on, data: { value: picture }, flow: { value: 0 }, cut: { value: 0 }, far: { value: L }, radius: { value: radius }, from: { value: from }, cell: { value: STEP }, lines: { value: heights }, middle: { value: middle } };
    const tubes = new Mesh(net(280, 7, t => t * Math.PI * 2), new ShaderMaterial({ uniforms: shared, side: 2,
      vertexShader: `${READ} varying vec3 n, k; varying float glow;
        void main() {
          int j = int(position.z + .5); float way = position.x * far, x = way - flow, whole = step(cut, way), turn = from + way / radius;
          vec4 here = read(x, j), slope = (read(x + .008, j) - read(x - .008, j)) / .016; float odd = step(.5, here.w), mended = max(step(here.z, .5), odd);
          vec3 wall = vec3(sin(turn), 0., -cos(turn)), along = normalize(vec3(cos(turn), mix(slope.y, slope.x, whole), sin(turn)));
          n = wall * cos(position.y) + cross(wall, along) * sin(position.y);
          k = mix(mix(vec3(.80, .76, .85), vec3(1., .70, .34), odd), mix(vec3(1.), vec3(.58, .94, .76), mended), whole); glow = mix(.5 * odd, .66, whole);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(middle + wall * radius + vec3(0., lines[j] + mix(here.y, here.x, whole), 0.) + n * .023 * mix(here.z, 1., whole), 1.); }`,
      fragmentShader: `${LIT} varying vec3 n, k; varying float glow;
        void main() { vec3 m = normalize(n); float light = .50 + .16 * m.y + .46 * max(0., dot(m, normalize(vec3(.42, .46, .78)))); gl_FragColor = vec4(mix(lit(k * light), k * (.80 + .22 * light), glow * (.35 + .65 * on)), 1.); }` }));
    const shade = new Mesh(net(140, 1, t => t * 2 - 1), new ShaderMaterial({ uniforms: shared, side: 2, transparent: true, depthWrite: false,
      vertexShader: `${READ} varying float v, dark;
        void main() { // the wall bends into the floor below .8 m, and the shadow follows it
          int j = int(position.z + .5); float way = position.x * far, whole = step(cut, way), turn = from + way / radius - .04; vec4 here = read(way - flow, j);
          float h = lines[j] + mix(here.y, here.x, whole) - .14 + position.y * .11, r = middle.z - .016, d = .8 - h; if (d > 0.) r -= .8 - sqrt(max(0., .64 - d * d));
          v = position.y; dark = mix(here.z, 1., whole); gl_Position = projectionMatrix * modelViewMatrix * vec4(middle + vec3(sin(turn) * r, h, -cos(turn) * r), 1.); }`,
      fragmentShader: 'uniform float on; varying float v, dark; void main() { float s = 1. - v * v; gl_FragColor = vec4(.07, .03, .10, s * s * dark * .42 * on); }' }));
    for (const m of [tubes, shade]) { m.frustumCulled = false; group.add(m) }
    /* new measurements between two places, with gaps and odd values in them */
    const fill = (x0, x1) => {
      const parts = Math.max(1, Math.floor((x1 - x0) / .57)), wide = (x1 - x0) / parts;
      for (let j = 0; j < 4; j++) {
        const shift = Math.random() * 5 | 0, faults = [];
        for (let i = 0; i < parts; i++) {
          const kind = ['gap', 'odd', 'gap', 'odd', ''][(i + shift) % 5], mid = x0 + (i + .5) * wide + (Math.random() - .5) * .16, half = .09 + Math.random() * .075;
          if (kind === 'gap') faults.push({ a: mid - half, b: mid + half }); else if (kind) faults.push({ at: Math.round(mid / STEP) * STEP, high: (j && Math.random() < .35 ? -1 : 1) * (.17 + Math.random() * .07) });
        }
        const rough = n => (Math.abs(Math.sin(n * 12.99 + j * 78.2) * 43758.5) % 1 - .5) * .028;
        for (let i = Math.floor(x0 / STEP); i < x1 / STEP; i++) {
          const x = i * STEP, whole = CURVES[j](x), knot = Math.floor(x / .09), t = x / .09 - knot;
          let raw = whole + rough(knot) * (1 - t) + rough(knot + 1) * t, there = 1, odd = 0;
          for (const f of faults) {
            if (f.high) { const near = 1 - Math.abs(x - f.at) / (3.5 * STEP); if (near > 0) { raw = whole + f.high * near; odd = 1 } }
            else { const out = Math.max(f.a - x, x - f.b); there = Math.min(there, out <= 0 ? 0 : out < .024 ? Math.sqrt(1 - (1 - out / .024) ** 2) : 1) }
          }
          data.set([whole, raw, there, odd], (j * CELLS + around(i, CELLS)) * 4);
        }
      }
      picture.needsUpdate = true;
    };

    // ---- the carriage, and the clips that hold the tubes ----
    const cart = new Group(), body = boxes(on, 16), clips = boxes(on, 24), z = d => d - radius; cart.position.copy(middle); cart.add(body); group.add(cart, clips);
    put(body, 0, .30, .055, .21, .03, 0, .165, z(.13), 0, ...WHITE); put(body, 1, .15, .045, .10, .025, 0, 2.90, z(.10), 0, ...WHITE);
    [[-.20, -.04], [.20, -.04], [-.20, .30], [.20, .30]].forEach(([x, d], i) => put(body, 2 + i, .05, .05, .02, .02, x, .10, z(d), 0, ...BLACK));
    [-.075, .075].forEach((x, i) => put(body, 6 + i, .013, 1.335, .013, .013, x, 1.535, z(.115), 0, ...STEEL));
    const bars = [0, 1, 2, 3, 4, 5].map(k => { const a = angle(at('bar' + k)); return { way: (a - from) * radius, x: middle.x + Math.sin(a) * (radius + .03), z: middle.z - Math.cos(a) * (radius + .03) } });

    // ---- the dial ----
    const dial = new Group(), hub = at('dial'), ex = at('dial x').sub(hub), ey = at('dial y').sub(hub), hand = new BufferGeometry(), P = [[-.13, 0, 0], [0, .024, 0], [.505, 0, 0], [0, -.024, 0], [0, 0, .014]];
    dial.applyMatrix4(new Matrix4().makeBasis(ex, ey, new Vector3().crossVectors(ex, ey)).setPosition(hub)); group.add(dial);
    hand.setAttribute('position', new BufferAttribute(new Float32Array([0, 4, 1, 1, 4, 2, 2, 4, 3, 3, 4, 0].flatMap(i => P[i])), 3)); hand.computeVertexNormals();
    const needle = new Mesh(hand, solid('#8a3557', on)), under = new Mesh(hand, new ShaderMaterial({ uniforms: { on }, transparent: true, depthWrite: false, vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'uniform float on; void main() { gl_FragColor = vec4(.20, .12, .24, .26 * on); }' }));
    const cap = new Mesh(new CylinderGeometry(.030, .030, .022, 20).rotateX(Math.PI / 2), solid('#a9b0ba', on)), glass = studio.board(.272, .128, 256);
    under.position.set(-.010, -.016, -.014); cap.position.z = .018; glass.mesh.position.set(0, -.355, -.009); dial.add(under, needle, cap, glass.mesh);
    let value = .72, push = 0, wheel = 7, drawn = 0, rest = 0;
    const write = () => { // the number under the needle; its middle digit is a wheel
      const { pen: c, canvas: { width: w, height: h } } = glass; c.fillStyle = '#2a1f33'; c.fillRect(0, 0, w, h); c.fillStyle = '#f3f6f8'; c.font = '104px "Studio Rozha"';
      const [a, b, d] = ['0.', '8', '2'].map(t => c.measureText(t).width), x = (w - a - b - d) / 2;
      c.fillText('0.', x, h * .80); c.fillText('2', x + a + b, h * .80); for (const n of [7, 8]) c.fillText(n, x + a + (b - c.measureText(n).width) / 2, h * .80 + (n - wheel) * h);
      glass.fresh(); drawn = wheel;
    };

    // ---- what happens ---- repair to the left, hold, then new measurements flow in from the left and take the carriage back with them
    let place = L * (calm ? .5 : .80), speed = 0, flow = 0, phase = 'repair', time = 0, led = 0, deaf = 0, pointer = 0;
    const done = () => place <= END + .01, next = name => { phase = name; time = 0 }, index = (j, x) => (j * CELLS + around(Math.round(x / STEP), CELLS)) * 4;
    const move = (to, fast, dt) => {
      speed += (clamp((to - place) * 3.2, -fast, fast) - speed) * (1 - Math.exp(-dt * 6)); place = clamp(place + speed * dt, END, L - END);
      if (Math.abs(to - place) > .009) return false;
      place = to; speed = 0; return true;
    };
    const renew = () => { fill(-flow - (L - END - place) - .1, -flow); next('arrive') };
    const show = () => {
      cart.rotation.y = -(from + place / radius); shared.flow.value = around(flow, 2 * L); shared.cut.value = done() ? -1 : place >= L - END - .01 ? L + 1 : place;
      heights.forEach((h, j) => {
        const y = h + CURVES[j](place - flow), i = index(j, place - flow), bad = !done() && (data[i + 2] < .5 || data[i + 3] > .5);
        put(body, 8 + j, .135, .085, .065, .035, 0, y, z(.085), 0, ...DARK); put(body, 12 + j, .028, .028, .012, .012, 0, y, z(.158), 1, ...(bad ? AMBER : MINT));
        bars.forEach((bar, k) => { const i = index(j, bar.way - flow), raw = bar.way < shared.cut.value && data[i + 2] > .5; put(clips, j * 6 + k, .020, .034, .022, .018, bar.x, h + data[raw ? i + 1 : i], bar.z, 0, ...STEEL) });
      });
      body.instanceMatrix.needsUpdate = clips.instanceMatrix.needsUpdate = true; needle.rotation.z = under.rotation.z = (225 - (value - .5) * 540) * Math.PI / 180;
    };
    // which place along the tubes is under the pointer?
    const p = new Vector3(), screen = way => { const a = from + way / radius; return p.set(middle.x + Math.sin(a) * radius, 1.7, middle.z - Math.cos(a) * radius).applyMatrix4(group.matrixWorld).project(studio.camera).x };
    const below = x => { let a = END, b = L - END; for (let i = 0; i < 9; i++) { const m = (a + b) / 2; if (screen(m) < x) a = m; else b = m } return (a + b) / 2 };
    fill(-.1, L + .1); write(); show();

    return {
      step(t, dt) {
        if (calm) return;
        time += dt; deaf -= dt;
        const was = place;
        if (led > 0) { led -= dt; move(below(pointer), 2.6, dt); next('repair') }
        else if (phase === 'repair') { if (move(END, .46, dt)) next('whole') }
        else if (phase === 'whole') { if (time > 3.6) renew() }
        else if (phase === 'arrive') { const there = move(L - END, 1.25, dt); flow += place - was; if (there) next('wait') }
        else if (time > 1.4) next('repair');
        // the needle has some weight and swings a little
        const goal = done() ? .82 : .72; push += ((goal - value) * 60 - push * 8) * dt; value += push * dt;
        wheel += ((done() ? 8 : 7) - wheel) * (1 - Math.exp(-dt * 5)); rest += dt; if (Math.abs(wheel - drawn) > .01 && rest > .05) { rest = 0; write() }
        glass.mesh.material.uniforms.shine.value = .3 + .7 * on.value; show();
      },
      point(x, y) { if (!calm && deaf <= 0 && y > -.8 && x > screen(0) - .04 && x < screen(L) + .04) { pointer = x; led = 1.6 } },
      act(name) {
        if (name !== 'click') return;
        if (calm) { place = done() ? L - END : END; value = done() ? .82 : .72; wheel = done() ? 8 : 7; write(); show(); return }
        led = 0; deaf = 6; // for a moment the pointer leaves the carriage alone
        if (phase === 'wait') next('repair'); else if (phase !== 'arrive') renew();
      },
    };
  },
};
