/* Nyaay: a judgment taller than a person. A reading lamp looks for the paragraph that answers the question, the number of that
   paragraph lights up, and a cord runs from it to the answer. The visitor can take the lamp and look for the paragraph himself. */
import {
  Group, Mesh, InstancedMesh, BufferGeometry, BufferAttribute, BoxGeometry, CylinderGeometry, SphereGeometry, TubeGeometry, CatmullRomCurve3,
  ShaderMaterial, CanvasTexture, Color, Matrix4, Vector2, Vector3, Vector4, AdditiveBlending, DoubleSide, NoColorSpace,
} from './three.js';
import { solid, clamp, mix, calm } from './studio.js';

// measures in metres, the same as in the Blender file; a place on a page is written as metres from the gutter and metres above its lower edge
const GUTTER = [-1.22, .52], WIDE = 1.9, HIGH = 2.42, FOOT = .23;
const RIGHT = { turn: 9 * Math.PI / 180, thick: .17 }; // the page with the paragraphs: how far it is turned, how much paper lies under it
const TOP = 2.085, SIZE = .083, STEP = .1085, GAP = .080, INDENT = .31, NUMBER = .165;
const ARM = 1.12, REACH = 1.12, RAIL = { at: [2.16, 2.90, 1.95], turn: 13 * Math.PI / 180 };
const BLUE = '#1746a8', STEEL = '#8d949f', MINT = '#49d69a', INK = '#111d36', WARM = '#ffd9a6';

// a made-up judgment and three questions about it; `path` is the order in which the lamp looks at the paragraphs
const PARAGRAPHS = [
  [1, ['This appeal concerns a cheque issued', 'in discharge of a legally enforceable', 'debt which was returned unpaid for', 'insufficient funds.']],
  [7, ['Where the drawer fails to pay the', 'amount within fifteen days of receiving', 'the demand notice, the cause of action', 'for a complaint arises upon the expiry', 'of that fifteen day period.']],
  [8, ['The complaint must be filed', 'within one month of the date on which', 'the cause of action arises.']],
  [12, ['The demand notice must be issued', 'within thirty days of the receipt of', 'information from the bank regarding', 'the return of the cheque.']],
].map(([number, lines], i, all) => { const top = TOP - all.slice(0, i).reduce((sum, p) => sum + p[1].length * STEP + GAP, 0); return { number, lines, top, low: top - lines.length * STEP } });
const QUESTIONS = [
  { ask: ['By when must', 'the notice be sent?'], answer: 'Within thirty days', words: 'within thirty days', path: [0, 1, 2, 3] },
  { ask: ['How long does the', 'drawer have to pay?'], answer: 'Fifteen days', words: 'within fifteen days', path: [2, 0, 1] },
  { ask: ['When must the', 'complaint be filed?'], answer: 'Within one month', words: 'within one month', path: [3, 0, 2] },
];
const LOOK = 1.2, STAY = 6.4, LEAVE = 1.05; // seconds: for one paragraph, for the answer, for the change to the next question

const colour = c => new Color().setStyle(c, NoColorSpace), soft = t => t * t * (3 - 2 * t);
const at = (s, h, up = 0) => new Vector3(GUTTER[0] + Math.cos(RIGHT.turn) * s - Math.sin(RIGHT.turn) * (RIGHT.thick + up), FOOT + h, GUTTER[1] + Math.sin(RIGHT.turn) * s + Math.cos(RIGHT.turn) * (RIGHT.thick + up));
const fonts = Promise.all([['Rozha One', 'rozha.woff2'], ['Hanken Grotesk', 'hanken.woff2', { weight: '100 900' }]].map(async ([name, file, more]) => document.fonts.add(await new FontFace(name, `url(${file})`, more).load())));

const LIT = 'uniform float on; vec3 lit(vec3 c) { return mix(vec3(.30, .40, .62) * dot(c, vec3(.3, .55, .15)) * .34, c, on); }';
/* painted metal and card: a colour for every corner, soft light from the left and a dull shine */
const enamel = on => new ShaderMaterial({
  uniforms: { on }, side: DoubleSide,
  vertexShader: 'attribute vec3 tint; varying vec3 n, k; void main() { k = tint; n = normalMatrix * normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `${LIT} varying vec3 n, k; void main() { vec3 m = normalize(gl_FrontFacing ? n : -n), key = normalize(vec3(-.62, .50, .60));
    float light = .34 + .20 * (.5 + .5 * m.y) + .62 * max(0., dot(m, key)), shine = pow(max(0., dot(m, normalize(key + vec3(0., 0., 1.)))), 26.);
    gl_FragColor = vec4(lit(k * light + shine * .22), 1.); }`,
});
/* the paper: its studio light was worked out beforehand; the print, the beam of the lamp and the numbers that light up are added here */
const paper = (on, light, print, lamp, more = {}) => new ShaderMaterial({
  uniforms: { on, map: light, print: { value: print }, ...lamp }, ...more,
  vertexShader: 'uniform vec3 lo, size; attribute vec2 at; varying vec2 u; varying vec3 p; void main() { u = at; p = lo + position * size; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }',
  fragmentShader: `${LIT} uniform sampler2D map, print; uniform vec3 head, aim; uniform float power; uniform vec4 heights, warm, mint, words; uniform vec2 shade; varying vec2 u; varying vec3 p;
    void main() {
      vec2 q = u * vec2(${WIDE}, ${HIGH}); vec3 c = texture2D(map, u).rgb, way = p - head;
      #ifdef TITLE
        vec2 d = (q - shade) / vec2(.30, .24); c *= 1. - .30 * exp(-dot(d, d)); // the shadow of the lamp
      #endif
      c = lit(c);
      float beam = smoothstep(.925, .988, dot(normalize(way), aim)) * power * mix(.45, 1., on);
      c = 1. - (1. - c) * (1. - beam * vec3(.94, .82, .60));
      #ifndef TITLE
        vec2 w = smoothstep(vec2(-.008), vec2(.008), q - words.xy) * smoothstep(vec2(-.008), vec2(.008), words.zw - q); c = mix(c, c * vec3(.56, 1., .76), w.x * w.y);
        for (int i = 0; i < 4; i++) {
          float r = distance(q, vec2(${NUMBER}, heights[i])), disc = smoothstep(.121, .115, r);
          c = mix(c, vec3(1., .85, .62), disc * warm[i]); c = mix(c, vec3(.36, .90, .66), disc * mint[i]); c *= 1. - vec3(.34, .02, .20) * mint[i] * (1. - disc) * smoothstep(.27, .10, r);
        }
      #endif
      c *= mix(vec3(1.), vec3(.10, .14, .24), texture2D(print, u).r);
      gl_FragColor = vec4(c, 1.);
    }`,
});

/* ---- shapes ---- */
function shape(p, n, index, tint) {
  const g = new BufferGeometry(); g.setIndex(index);
  for (const [name, list] of [['position', p], ['normal', n], ['tint', tint]]) if (list) g.setAttribute(name, new BufferAttribute(new Float32Array(list), 3));
  return g;
}
/* a round thing: a profile of [radius, height] turned around the z axis */
function turned(profile, around = 30) {
  const p = [], n = [], index = [], row = around + 1;
  profile.forEach(([r, z], i) => {
    const a = profile[Math.max(0, i - 1)], b = profile[Math.min(profile.length - 1, i + 1)], out = b[1] - a[1], up = a[0] - b[0], l = Math.hypot(out, up) || 1;
    for (let j = 0; j <= around; j++) { const c = Math.cos(j / around * 2 * Math.PI), s = Math.sin(j / around * 2 * Math.PI); p.push(r * c, r * s, z); n.push(c * out / l, s * out / l, up / l) }
    if (i) for (let j = 0; j < around; j++) { const k = (i - 1) * row + j; index.push(k, k + 1, k + row, k + 1, k + row + 1, k + row) }
  });
  return shape(p, n, index);
}
/* several shapes in one piece, each in its own colour */
function piece(parts) {
  const p = [], n = [], k = [], index = [];
  for (const [g, c] of parts) { const first = p.length / 3, { r, g: green, b } = colour(c); p.push(...g.attributes.position.array); n.push(...g.attributes.normal.array); for (let i = first; i < p.length / 3; i++) k.push(r, green, b); for (const i of g.index.array) index.push(first + i) }
  return shape(p, n, index, k);
}
const rod = (r, h, x, y) => new CylinderGeometry(r, r, h, 8, 1).translate(x, y, 0), joint = y => new CylinderGeometry(.036, .036, .10, 18).rotateZ(Math.PI / 2).translate(0, y, 0);

export default {
  id: 'nyaay', file: 'nyaay.bin',
  shot: { pos: [-1.8, 1.95, 7.7], look: [.42, 1.34, .7], fov: 35.6, need: 8.15, tall: { pos: [-1.6, 1.4, 7.4], look: [-.55, 1.06, .7], fov: 44.7, need: 2.55 } },
  async build({ group, on, marks, parts, studio }) {
    await fonts;
    const metal = enamel(on), add = (geometry, material, to = group) => { const m = new Mesh(geometry, material); to.add(m); return m };

    /* the print on both pages */
    const print = (draw, dots) => {
      const c = Object.assign(document.createElement('canvas'), { width: Math.round(dots * WIDE / HIGH), height: dots }), pen = c.getContext('2d'), k = dots / HIGH;
      pen.fillRect(0, 0, c.width, dots); pen.fillStyle = '#fff'; draw((text, s, h, size, font, align = 'left') => { pen.font = `${font.replace('*', `${size * k}px`)}`; pen.textAlign = align; pen.fillText(text, s * k, (HIGH - h) * k); return pen.measureText(text).width / k }, pen, k);
      const t = new CanvasTexture(c); t.colorSpace = NoColorSpace; t.anisotropy = 8; return t;
    };
    const HANKEN = '560 * "Hanken Grotesk"', ROZHA = '400 * "Rozha One"';
    for (const p of PARAGRAPHS) { p.middle = (p.top + p.low) / 2 + .01; p.centre = p.top - .030 }
    const text = print((write, pen, k) => {
      write('Sample Finance Ltd v. Demo Traders', INDENT, HIGH - .17, .060, HANKEN);
      for (const p of PARAGRAPHS) {
        write(String(p.number), NUMBER, p.centre - .052, .165, ROZHA, 'center');
        p.lines.forEach((line, i) => {
          const h = p.top - SIZE * .72 - i * STEP; write(line, INDENT, h, SIZE, HANKEN);
          for (const q of QUESTIONS) { const from = line.indexOf(q.words); if (from >= 0) { const s = INDENT + pen.measureText(line.slice(0, from)).width / k; q.box = [s - .015, h - .026, s + pen.measureText(q.words).width / k + .015, h + .075]; q.to = p } }
        });
      }
    }, 1024);
    const title = print(write => {
      const s = .16; ['Sample', 'Finance Ltd', '', 'Demo', 'Traders'].forEach((line, i) => write(line, s, HIGH - [.50, .75, 0, 1.24, 1.49][i], .255, ROZHA));
      write('v.', s, HIGH - .97, .15, ROZHA); write('Fictional High Court', s, .22, .092, HANKEN);
    }, 512);
    const light = { head: { value: new Vector3() }, aim: { value: new Vector3() }, power: { value: 1 }, heights: { value: new Vector4(...PARAGRAPHS.map(p => p.centre)) }, warm: { value: new Vector4() }, mint: { value: new Vector4() }, words: { value: new Vector4() }, shade: { value: new Vector2(9, 9) } };
    for (const [name, picture, more] of [['page', text], ['title', title, { defines: { TITLE: 1 } }]]) { const m = parts[name], { map, lo, size } = m.material.uniforms; m.material = paper(on, map, picture, { ...light, lo, size }, more) }

    /* the reading lamp: two arms that bend like a real one, and a shade */
    const arm = (length, joints) => add(piece([...[-.028, .028].map(x => [rod(.011, length, x, length / 2), STEEL]), ...joints.map(y => [joint(y), BLUE])]), metal), lower = arm(ARM, [0]), upper = arm(REACH, [0, REACH]);
    const shade = add(piece([[turned([[0, -.215], [.032, -.21], [.07, -.20], [.079, -.17], [.079, -.08], [.12, -.03], [.185, .06], [.225, .17]]), BLUE], [turned([[.225, .17], [.216, .168], [.178, .06], [.11, -.025], [0, -.03]]), '#fff1d6']]), metal);
    const bulb = add(new SphereGeometry(.066, 16, 12), solid(WARM, on, { glow: 1 })), halo = studio.glow(WARM, 1.0), haze = add(turned([[.20, 0], [.32, .25], [.44, .5], [.56, .75], [.68, 1]], 40), new ShaderMaterial({
      uniforms: { on, power: light.power }, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
      vertexShader: 'varying float far, face; void main() { far = position.z; vec4 q = modelViewMatrix * vec4(position, 1.); face = dot(normalize(normalMatrix * normal), normalize(-q.xyz)); gl_Position = projectionMatrix * q; }',
      fragmentShader: 'uniform float on, power; varying float far, face; void main() { float a = pow(abs(face), 1.7) * pow(1. - far, 1.4) * .30 * power * mix(.35, 1., on); gl_FragColor = vec4(vec3(1., .84, .60) * a, 1.); }',
    }));
    group.add(halo);
    const shoulder = new Vector3(...marks.shoulder), out = new Vector3(-.62, .66, .42), X = new Vector3(), Y = new Vector3(), Z = new Vector3(0, 0, 1), W = new Vector3(), B = new Matrix4();
    const lay = (mesh, from, to, side) => { Y.subVectors(to, from).normalize(); X.copy(side).addScaledVector(Y, -side.dot(Y)).normalize(); mesh.quaternion.setFromRotationMatrix(B.makeBasis(X, Y, W.crossVectors(X, Y))); mesh.position.copy(from) };
    const eye = { s: 1, h: QUESTIONS[0].to.middle }, wrist = new Vector3(), elbow = new Vector3(), side = new Vector3(), aim = new Vector3();
    let tall = false;
    const bend = () => {
      const spot = at(eye.s, eye.h); wrist.set(tall ? -1.62 : -1.74, FOOT + .66 + eye.h * .60, 2.30); aim.subVectors(spot, wrist); const far = aim.length(); aim.divideScalar(far);
      const d = side.subVectors(wrist, shoulder), r = Math.min(d.length(), ARM + REACH - .002); d.normalize(); const k = (r * r + ARM * ARM - REACH * REACH) / (2 * r), off = Math.sqrt(Math.max(0, ARM * ARM - k * k));
      elbow.copy(out).addScaledVector(d, -out.dot(d)).normalize().multiplyScalar(off).addScaledVector(d, k).add(shoulder);
      const across = new Vector3().subVectors(elbow, shoulder).cross(d).normalize(); lay(lower, shoulder, elbow, across); lay(upper, elbow, wrist, across);
      for (const m of [shade, bulb, haze]) { m.quaternion.setFromUnitVectors(Z, aim); m.position.copy(wrist) }
      bulb.position.addScaledVector(aim, .06); halo.position.copy(wrist).addScaledVector(aim, .2); haze.position.addScaledVector(aim, .15); haze.scale.set(1, 1, far - .1);
      light.head.value.copy(wrist).addScaledVector(aim, -.25); light.aim.value.copy(aim); light.shade.value.set(1.00 - (wrist.x + 1.74), wrist.y - FOOT - .34);
    };

    /* the two cards: the question hangs on the rail, the answer hangs on the question */
    const hang = new Group(), wires = new InstancedMesh(new BoxGeometry(.008, 1, .008), solid(STEEL, on), 2); group.add(hang); hang.add(wires); wires.frustumCulled = false;
    const card = (high, y) => {
      const hinge = new Group(), front = studio.board(1.95, high, 1024); hinge.position.y = y; hang.add(hinge); front.mesh.material.uniforms.shine = on; front.mesh.position.set(0, -high / 2, .011); hinge.add(front.mesh);
      add(piece([[new BoxGeometry(1.95, high, .02).translate(0, -high / 2, 0), '#e4e1d8'], ...[-.72, .72].map(x => [new BoxGeometry(.07, .06, .04).translate(x, 0, 0), '#15171c'])]), metal, hinge);
      return { hinge, draw(what) { const { pen, canvas: { width: w, height: h } } = front, g = pen.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#fbf8f1'); g.addColorStop(1, '#ebe6da'); pen.fillStyle = g; pen.fillRect(0, 0, w, h); pen.fillStyle = INK; what(pen, w / 1.95); front.fresh() } };
    };
    const question = card(.50, 0), answer = card(.42, -.545);
    const letter = q => {
      question.draw((pen, k) => { pen.font = `${.175 * k}px "Rozha One"`; q.ask.forEach((line, i) => pen.fillText(line, .115 * k, (.215 + i * .19) * k)) });
      answer.draw((pen, k) => { pen.fillStyle = MINT; pen.beginPath(); pen.arc(.185 * k, .21 * k, .125 * k, 0, 7); pen.fill(); pen.fillStyle = INK; pen.textAlign = 'center'; pen.font = `${.17 * k}px "Rozha One"`; pen.fillText(q.to.number, .185 * k, .265 * k); pen.textAlign = 'left'; pen.font = `${.175 * k}px "Rozha One"`; pen.fillText(q.answer, .375 * k, .268 * k) });
    };

    /* the cord: from the number, along under the paragraph, to the answer */
    const cord = add(new BufferGeometry(), solid(MINT, on, { glow: .85 })); cord.frustumCulled = false;
    const tie = q => {
      const { centre, low } = q.to, end = (u, y, z) => hang.localToWorld(new Vector3(u, y, z)); hang.updateWorldMatrix(true, false);
      const over = tall ? [at(WIDE - .22, low - .035, .03), at(WIDE - .09, low + .10, .03), at(WIDE - .08, 1.50, .06), group.worldToLocal(end(.90, -.985, .02))] : [at(WIDE - .06, low - .03, .03), group.worldToLocal(end(-1.36, -1.20 + (low - .1) * .35, .10)), group.worldToLocal(end(-.975, -.765, .02))];
      cord.geometry.dispose(); cord.geometry = new TubeGeometry(new CatmullRomCurve3([at(NUMBER, centre - .12, .02), at(NUMBER, low, .02), at(INDENT, low - .035, .02), at(.95, low - .035, .03), at(1.45, low - .035, .03), ...over], false, 'centripetal'), 120, .0105, 6);
    };

    /* ---- the show ---- everything follows from the number of seconds since the question was asked */
    let turn = 0, q = QUESTIONS[0], found = .5 + q.path.length * LOOK, clock = found - .7, hold = 0, stay = 0, shown = 0;
    const hand = { s: 1, h: 1 }, swing = x => x <= 0 ? 1 : Math.exp(-4.4 * x) * Math.cos(6.6 * x), part = (a, b) => clamp((clock - a) / (b - a), 0, 1);
    const next = () => { turn = (turn + 1) % 3; q = QUESTIONS[turn]; found = .5 + q.path.length * LOOK; clock = 0; stay = 0; letter(q); tie(q) };
    const show = dt => {
      const end = found + STAY, free = hold > 0, under = PARAGRAPHS.findIndex(p => eye.h < p.top + .04 && eye.h > p.low - .04), right = PARAGRAPHS[under] === q.to;
      // the visitor holds the lamp: the show waits until he has found the paragraph, or lets go
      if (free && clock > .8 && clock < found) { stay = right ? stay + dt : 0; if (stay > .3) clock = found } else clock += dt;
      hold = Math.max(0, hold - dt);
      if (clock > end + LEAVE) next();
      const j = clamp(Math.floor((clock - .5) / LOOK), 0, q.path.length - 1), r = clamp((clock - .5) / LOOK - j, 0, 1), p = PARAGRAPHS[q.path[j]], to = free ? hand : { s: mix(.70, j === q.path.length - 1 ? 1.02 : 1.42, r), h: p.middle }, k = 1 - Math.exp(-dt * (free ? 9 : 5.5));
      eye.s += (to.s - eye.s) * k; eye.h += (to.h - eye.h) * k; bend();
      const lit = clock > found && clock < end, target = PARAGRAPHS.indexOf(q.to);
      for (let i = 0; i < 4; i++) {
        const w = light.warm.value.getComponent(i), m = light.mint.value.getComponent(i);
        light.warm.value.setComponent(i, w + ((i === under && !(lit && i === target) ? .8 : 0) - w) * (1 - Math.exp(-dt * 9))); light.mint.value.setComponent(i, m + ((lit && i === target ? 1 : 0) - m) * (1 - Math.exp(-dt * 8)));
      }
      const [a, b, c, d] = q.box; light.words.value.set(a, b, mix(a - .02, c, soft(part(found + .2, found + .75)) * (1 - part(end, end + .4))), d);
      shown = soft(part(found + .35, found + 1.2)) * (1 - soft(part(end, end + .5))); cord.geometry.setDrawRange(0, Math.floor(120 * shown) * 36); cord.visible = shown > 0;
      light.power.value = mix(.78, 1, light.mint.value.getComponent(target));
      question.hinge.rotation.x = clock < end ? 1.75 * swing(clock) : 1.75 * soft(part(end + .45, end + .95));
      answer.hinge.rotation.x = clock < end ? 2.9 * swing(clock - found - 1.05) : 2.9 * soft(part(end + .15, end + .75)); answer.hinge.visible = answer.hinge.rotation.x < 2.6;
    };
    letter(q);

    return {
      fit(narrow) {
        tall = narrow; if (narrow) { hang.position.copy(at(.95, 2.40, .30)); hang.rotation.y = -RIGHT.turn; hang.scale.setScalar(.80) } else { hang.position.set(...RAIL.at); hang.rotation.y = -RAIL.turn; hang.scale.setScalar(1) }
        for (const i of [0, 1]) { const long = narrow ? 1.6 : .07; wires.setMatrixAt(i, B.makeScale(1, long, 1).setPosition(i ? .72 : -.72, long / 2, 0)) }
        answer.hinge.position.y = narrow ? -.50 : -.545; wires.instanceMatrix.needsUpdate = true; tie(q); show(0);
      },
      step(t, dt) { if (calm) { clock = found + 3; dt = 1 } show(dt) },
      /* the pointer takes the lamp, as long as it is over the page */
      point(x, y) {
        const a = studio.aim(group, x, y, 0), way = studio.aim(group, x, y, 3).sub(a), o = at(0, 0), n = new Vector3(-Math.sin(RIGHT.turn), 0, Math.cos(RIGHT.turn)); a.addScaledVector(way, o.clone().sub(a).dot(n) / way.dot(n)).sub(o);
        const s = a.x * Math.cos(RIGHT.turn) + a.z * Math.sin(RIGHT.turn), h = a.y;
        if (s > -.1 && s < WIDE + .1 && h > -.05 && h < HIGH + .05) { hand.s = clamp(s, .2, 1.75); hand.h = clamp(h, .15, 2.2); hold = 2.2 }
      },
      act() { clock = clock < found ? found : Math.max(clock, found + STAY) },
    };
  },
};
