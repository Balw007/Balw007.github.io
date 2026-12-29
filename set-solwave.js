/* Sol Wave: solar panels at night. A looking glass on an arm shows them in heat colours; when it finds a hot cell, the lamp at that cell comes on.
   It is a drawing of the idea, not the output of the model. */
import { Group, Mesh, BufferGeometry, BufferAttribute, BoxGeometry, CylinderGeometry, PlaneGeometry, ShaderMaterial, Vector3, Color, NoColorSpace } from './three.js';
import { clamp, mix, calm } from './studio.js';

// the measures of the panels in metres, the same as in the Blender file; 0, 0 is the middle of the lower edge
const CELL = .143, EDGE = .03, GAP = .02, PW = 6 * CELL + 2 * EDGE, PH = 10 * CELL + 2 * EDGE, AW = 3 * PW + 2 * GAP, AH = 2 * PH + GAP;
const SHOULDER = [AW / 2 + .20, 1.50], ARM = 1.52, RADIUS = .44, FAR = .17; // where the arm turns, its two halves, the glass, how far it hangs before the panels
const cell = (i, j) => [-AW / 2 + Math.floor(i / 6) * (PW + GAP) + EDGE + (i % 6 + .5) * CELL, Math.floor(j / 10) * (PH + GAP) + EDGE + (j % 10 + .5) * CELL];
const HOT = [cell(8, 6), cell(3, 14), cell(14, 12)], AMBER = '#ffb45c', soft = t => t * t * (3 - 2 * t), n = v => v.toFixed(4);

const LIT = 'uniform float on; vec3 lit(vec3 c) { return mix(vec3(.30, .40, .62) * dot(c, vec3(.3, .55, .15)) * .34, c, on); }';
const HEAT = `uniform float time; uniform vec2 ring; uniform vec3 hot[3];
  // the cell at this place, the place inside the cell (-.5 to .5), and whether it is a cell or the edge of a panel
  float find(vec2 q, out vec2 f, out vec2 id) {
    vec2 pitch = vec2(${n(PW + GAP)}, ${n(PH + GAP)}), s = vec2(q.x + ${n(AW / 2)}, q.y), panel = floor(s / pitch), c = (s - panel * pitch - ${n(EDGE)}) / ${n(CELL)};
    f = fract(c) - .5; id = floor(c) + panel * vec2(7., 13.); return step(0., c.x) * step(c.x, 6.) * step(0., c.y) * step(c.y, 10.);
  }
  float hash(vec2 v) { return fract(sin(dot(v, vec2(12.99, 78.23))) * 43758.5); }
  vec3 heat(vec2 q) {
    vec2 f, id; float inside = find(q, f, id), k = hash(id), t = .13 + .10 * k + .04 * sin(q.x * 2.1 + 1.) + .04 * sin(q.y * 1.7) + .012 * sin(time * 2.6 + k * 40.);
    t = mix(.05, t * mix(1., .5, step(.48, max(abs(f.x), abs(f.y)))), inside);
    for (int i = 0; i < 3; i++) { vec2 d = abs(q - hot[i].xy) / ${n(CELL)}; t += .62 * step(max(d.x, d.y), .48) + .40 * exp(-dot(d, d) * .42); }
    vec3 c = mix(vec3(.047, .031, .125), vec3(.204, .063, .361), clamp(t / .16, 0., 1.)); c = mix(c, vec3(.667, .125, .345), clamp((t - .16) / .22, 0., 1.));
    c = mix(c, vec3(.941, .408, .157), clamp((t - .38) / .24, 0., 1.)); c = mix(c, vec3(1., .80, .36), clamp((t - .62) / .22, 0., 1.)); return mix(c, vec3(1., .965, .84), clamp((t - .84) / .21, 0., 1.));
  }`;

/* the panels: the baked light on blue cells, a dull reflection of the soft box above, and the heat inside the looking glass */
const panels = shared => new ShaderMaterial({
  uniforms: shared,
  vertexShader: `uniform vec3 lo, size, eye; uniform vec2 ring; attribute vec2 at; varying vec2 u, p, lens; varying vec3 w;
    void main() { u = at; p = vec2((at.x - .5) * ${n(AW)}, at.y * ${n(AH)}); lens = eye.xy + (p - eye.xy) * (eye.z - ${n(FAR)}) / eye.z - ring; w = lo + position * size; gl_Position = projectionMatrix * modelViewMatrix * vec4(w, 1.); }`,
  fragmentShader: `${LIT} ${HEAT} uniform sampler2D map; uniform vec3 stand, front; uniform vec2 joint; varying vec2 u, p, lens; varying vec3 w;
    float line(vec2 q, vec2 a, vec2 b) { vec2 d = b - a; return length(q - a - d * clamp(dot(q - a, d) / dot(d, d), 0., 1.)); }
    void main() {
      vec2 f, id; float inside = find(p, f, id), dot1 = fwidth(p.x) / ${n(CELL)}, k = hash(id);
      float blue = (1. - smoothstep(.487 - dot1, .487 + dot1, max(abs(f.x), abs(f.y)))) * (1. - smoothstep(.895 - dot1, .895 + dot1, abs(f.x) + abs(f.y)));
      float bus = blue * (1. - smoothstep(.02, .04 + dot1 * 5., abs(fract(f.x * 5.) - .5)));
      vec3 c = mix(vec3(.15, .19, .26), vec3(.024, .062, .185) * (.85 + .3 * k), blue); c = mix(vec3(.05, .07, .11), mix(c, vec3(.15, .20, .30), bus * .8), inside);
      // shadow of the arm and the rim
      vec2 s = p + vec2(.05, .10); float far = min(abs(length(s - ring) - ${n(RADIUS + .027)}) - .027, min(line(s, vec2(${n(SHOULDER[0])}, ${n(SHOULDER[1])}), joint), line(s, joint, ring)) - .035);
      c *= pow(texture2D(map, u).rgb, vec3(2.2)) * (1. - .5 * smoothstep(.09, -.02, far));
      vec3 r = reflect(w - stand, front), box = w + r * (3.5 - w.y) / max(r.y, .05); vec2 off = max(abs(box.xz - vec2(-1.1, 1.9)) - vec2(1.1, .25), 0.) / vec2(.55, .45);
      c += vec3(.030, .038, .052) * exp(-dot(off, off)) * (.6 + .4 * blue);
      c = pow(c, vec3(1. / 2.2));
      float round = length(lens) / ${n(RADIUS)}, soft = fwidth(round); c = mix(heat(p - lens * .12) * (1. - .35 * pow(min(round, 1.), 4.)), c, smoothstep(1. - soft, 1. + soft, round));
      for (int i = 0; i < 3; i++) { vec2 d = abs(p - hot[i].xy); float e = max(d.x, d.y) - ${n(CELL * .56)}; c += vec3(1., .70, .36) * hot[i].z * (exp(-abs(e) * 240.) * .8 + exp(-max(e, 0.) * 14.) * .14); }
      gl_FragColor = vec4(lit(min(c, 1.)), 1.);
    }`,
});
/* the small screen of the thermal camera: the whole array, and where the looking glass is */
const screen = shared => new ShaderMaterial({
  uniforms: shared, vertexShader: `varying vec2 p; void main() { p = vec2((uv.x - .5) * 3.5, uv.y * ${n(AH + .12)} - .06); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
  fragmentShader: `${LIT} ${HEAT} varying vec2 p; void main() { vec3 c = heat(p) * step(abs(p.x), ${n(AW / 2)}) * step(0., p.y) * step(p.y, ${n(AH)}); c = mix(vec3(.93, .95, .97), c, smoothstep(.02, .05, abs(length(p - ring) - ${n(RADIUS)}))); gl_FragColor = vec4(lit(c), 1.); }`,
});
/* the arm: painted metal in the cool light from above */
const metal = on => new ShaderMaterial({
  uniforms: { on }, vertexShader: 'attribute vec3 tint; varying vec3 m, k; void main() { m = mat3(modelMatrix) * normal; k = tint; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `${LIT} varying vec3 m, k; void main() { vec3 q = normalize(m); gl_FragColor = vec4(lit(min(vec3(1.), k * vec3(.92, .97, 1.05) * (.30 + .72 * smoothstep(-.5, 1., q.y)))), 1.); }`,
});

/* a round thing from its outline: pairs of radius and height, the outside downwards, the inside upwards */
function turned(outline, steps = 72) {
  const p = [], index = [], k = outline.length, g = new BufferGeometry();
  for (let i = 0; i < steps; i++) for (const [r, z] of outline) p.push(r * Math.cos(i / steps * 2 * Math.PI), r * Math.sin(i / steps * 2 * Math.PI), z);
  for (let i = 0; i < steps; i++) for (let j = 0; j < k - 1; j++) { const a = i * k + j, b = (i + 1) % steps * k + j; index.push(a, a + 1, b + 1, a, b + 1, b) }
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3)); g.setIndex(index); g.computeVertexNormals(); return g;
}
/* several simple shapes in one piece: [shape, colour, x, y, z] */
function piece(parts) {
  const p = [], m = [], k = [], index = [], g = new BufferGeometry();
  for (const [shape, colour, x, y, z] of parts) {
    const { position: P, normal: N } = shape.attributes, first = p.length / 3, c = new Color().setStyle(colour, NoColorSpace);
    for (let i = 0; i < P.count; i++) { p.push(P.getX(i) + x, P.getY(i) + y, P.getZ(i) + z); m.push(N.getX(i), N.getY(i), N.getZ(i)); k.push(c.r, c.g, c.b) }
    for (const i of shape.index.array) index.push(first + i);
  }
  for (const [name, list] of [['position', p], ['normal', m], ['tint', k]]) g.setAttribute(name, new BufferAttribute(new Float32Array(list), 3));
  g.setIndex(index); return g;
}

export default {
  id: 'solwave', file: 'solwave.bin',
  shot: { pos: [.08, 1.72, 7.5], look: [.14, 1.52, 0], fov: 35, need: 6.4, tall: { pos: [-1.0, 1.72, 7.4], look: [-1.12, 1.62, 0], fov: 40, need: 4.5 } },
  build({ group, on, marks, parts, studio }) {
    // a group in the measures of a flat thing: from its middle, a point to the right and a point above
    const at = name => new Vector3(...marks[name]);
    const seat = name => { const g = new Group(), zero = at(name), x = at(name + ' right').sub(zero), y = at(name + ' up').sub(zero), z = new Vector3().crossVectors(x, y); g.matrixAutoUpdate = false; g.matrix.makeBasis(x, y, z).setPosition(zero); group.add(g); return { g, zero, x, y, z } };
    const array = seat('array'), found = [0, 0, 0], lit = [0, 0, 0];

    const old = parts.glass.material.uniforms, shared = { on, time: { value: 0 }, ring: { value: [0, 0] }, joint: { value: [0, 0] }, hot: { value: HOT.map(([x, y]) => new Vector3(x, y, 0)) }, eye: { value: new Vector3(0, 0, 5) }, stand: { value: new Vector3() }, front: { value: array.z }, map: old.map, lo: old.lo, size: old.size };
    parts.glass.material = panels(shared);
    seat('screen').g.add(new Mesh(new PlaneGeometry(.26, .205), screen(shared)));
    const lamps = HOT.map(([x, y]) => { const g = studio.glow(AMBER, .42); g.position.set(x + CELL / 2, y + CELL / 2, .035); array.g.add(g); return g });

    // the two halves of the arm; the second one carries the glass
    const paint = metal(on), white = '#e3e9f0', black = '#1b1e25', tubes = (long, z) => [-1, 1].map(s => [new CylinderGeometry(.011, .011, long, 10).rotateZ(Math.PI / 2), white, long / 2, s * .032, z]);
    const joint = z => [[new CylinderGeometry(.055, .055, .05, 28).rotateX(Math.PI / 2), black, 0, 0, z], [new CylinderGeometry(.026, .026, .06, 20).rotateX(Math.PI / 2), white, 0, 0, z]], r = RADIUS;
    const upper = new Mesh(piece([...tubes(ARM, .27), ...joint(.27)]), paint), lower = new Mesh(piece([...tubes(ARM - r, .22), ...joint(.22),
      [turned([[r + .012, .034], [r + .018, .038], [r + .044, .038], [r + .054, .028], [r + .054, -.030], [r + .044, -.040], [r, -.040]]), white, ARM, 0, FAR], [turned([[r, -.040], [r, .022], [r + .012, .034]]), black, ARM, 0, FAR],
      ...Array.from({ length: 36 }, (_, i) => [new BoxGeometry(i % 3 ? .012 : .022, .004, .002).rotateZ(i * Math.PI / 18), black, ARM + Math.cos(i * Math.PI / 18) * (r + .031), Math.sin(i * Math.PI / 18) * (r + .031), FAR + .0385])]), paint);
    upper.position.set(...SHOULDER, 0); array.g.add(upper, lower);

    const glass = { x: -.32, y: 1.30 }, eye = new Vector3(), way = new Vector3();
    const draw = () => {
      let dx = glass.x - SHOULDER[0], dy = glass.y - SHOULDER[1], d = Math.hypot(dx, dy); const k = clamp(d, .3, 2 * ARM - .01) / d; dx *= k; dy *= k; d *= k;
      const x = SHOULDER[0] + dx, y = SHOULDER[1] + dy, h = Math.sqrt(ARM * ARM - d * d / 4), ex = SHOULDER[0] + dx / 2 + dy / d * h, ey = SHOULDER[1] + dy / 2 - dx / d * h; // the elbow
      upper.rotation.z = Math.atan2(ey - SHOULDER[1], ex - SHOULDER[0]); lower.position.set(ex, ey, 0); lower.rotation.z = Math.atan2(y - ey, x - ex);
      shared.ring.value[0] = x; shared.ring.value[1] = y; shared.joint.value[0] = ex; shared.joint.value[1] = ey;
      lamps.forEach((l, i) => { shared.hot.value[i].z = lit[i]; l.material.uniforms.power.value = lit[i] * 1.5 * on.value });
      eye.copy(studio.camera.position); group.worldToLocal(eye); shared.stand.value.copy(eye); eye.sub(array.zero); shared.eye.value.set(eye.dot(array.x), eye.dot(array.y), eye.dot(array.z));
    };

    // by itself the glass wanders: to some cell, to a hot one, to some cell, to the next hot one
    let leg = null, count = 0, rest = 0;
    const next = () => {
      const open = [0, 1, 2].filter(i => !found[i]), to = count++ % 2 === 0 && open.length ? HOT[open[0]] : [mix(-1.0, 1.0, Math.random()), mix(.5, 2.5, Math.random())];
      const from = [glass.x, glass.y], far = Math.hypot(to[0] - from[0], to[1] - from[1]), side = (Math.random() - .5) * .7;
      leg = { from, to, by: [(from[0] + to[0]) / 2 - (to[1] - from[1]) * side, (from[1] + to[1]) / 2 + (to[0] - from[0]) * side], t: 0, long: 1.2 + far * 1.5, stay: .9 };
    };
    const hand = { x: 0, y: 0, age: 9 }, near = [0, 0, 0];
    if (calm) { [glass.x, glass.y] = HOT[0]; found[0] = lit[0] = 1 }
    group.updateWorldMatrix(true, false); draw();

    return {
      point(x, y) { Object.assign(hand, { x, y, age: 0 }) },
      act() { found.fill(0); rest = 0 },
      step(t, dt) {
        shared.time.value = t; hand.age += dt; let follows = false;
        if (hand.age < 4) { // where the pointer meets the plane of the glass
          way.set(hand.x, hand.y, .5).unproject(studio.camera); group.worldToLocal(way); way.sub(array.zero);
          const a = shared.eye.value, b = [way.dot(array.x), way.dot(array.y), way.dot(array.z)], k = (a.z - FAR) / (a.z - b[2]), x = a.x + (b[0] - a.x) * k, y = a.y + (b[1] - a.y) * k;
          follows = Math.abs(x) < AW / 2 + .4 && y > -.3 && y < AH + .4;
          if (follows) { const go = 1 - Math.exp(-dt * 5); glass.x += (clamp(x, -AW / 2 + .2, AW / 2 - .1) - glass.x) * go; glass.y += (clamp(y, .25, AH - .2) - glass.y) * go; leg = null }
        }
        if (!follows && !calm) {
          if (!leg) next();
          leg.t = Math.min(1, leg.t + dt / leg.long); const k = soft(leg.t), q = i => (1 - k) * (1 - k) * leg.from[i] + 2 * k * (1 - k) * leg.by[i] + k * k * leg.to[i];
          glass.x = q(0); glass.y = q(1);
          if (leg.t === 1 && (leg.stay -= dt) < 0) leg = null;
        }
        HOT.forEach(([x, y], i) => { near[i] = Math.hypot(glass.x - x, glass.y - y) < .22 ? near[i] + dt : 0; if (near[i] > .35 && !rest) found[i] = 1; lit[i] += (found[i] - lit[i]) * (1 - Math.exp(-dt * 6)) });
        // all three found: a rest, then they go out one after another and the search begins again
        if (!calm && (rest || found.every(Boolean))) { rest += dt; HOT.forEach((_, i) => { if (rest > 4.5 + i * .5) found[i] = 0 }); if (rest > 6.5) rest = 0 }
        draw();
      },
    };
  },
};
