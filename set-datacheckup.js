/* DataCheckup: a made-up table as large as a wall. A light bar reads it column by column and stops at every mistake, and the note says
   what is wrong. Nothing is corrected by itself, just as in the real program: that is up to the visitor, with a click. */
import { InstancedMesh, InstancedBufferAttribute, BoxGeometry, CylinderGeometry, PlaneGeometry, Mesh, Group, ShaderMaterial, CanvasTexture, Matrix4, Vector3, Color, NoColorSpace, AdditiveBlending } from './three.js';
import { solid, clamp, ease, mix, LIT } from './studio.js';

const W = 3.10, H = 2.00, HEADS = ['id', 'city', 'visitors', 'open days', 'rating'], WIDE = [.46, .74, .74, .66, .50], ROWS = 8, DY = H / ROWS, DOTS = 440;
const LEFT = WIDE.map((_, i) => WIDE.slice(0, i).reduce((a, b) => a + b, 0)), CITIES = ['Delhi', 'Mumbai', 'Pune', 'Jaipur', 'Kochi', 'Surat'];
const colour = hex => new Color().setStyle(hex, NoColorSpace), HEAD = colour('#2f62d0'), PLAIN = colour('#eef3f8'), SIDE = colour('#c4d6ee'), AMBER = colour('#ffbb66'), MINT = colour('#7fe0b0'), GONE = colour('#1b2f63');
const any = (from, to) => from + Math.floor(Math.random() * (to - from + 1)), mix_up = list => list.map(v => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map(p => p[1]);

/* seven rows with one mistake of each of the five kinds that the program finds; `cells` are [row, column], `right` is what belongs there */
function table() {
  const rows = mix_up(CITIES).map((city, i) => [`${101 + i}`, city, `${any(900, 1480)}`, `${any(24, 26)}`, `${any(3, 5)}`]), [copy, a, b, c, d, other] = mix_up([0, 1, 2, 3, 4, 5]);
  const city = rows[other][1], number = rows[b][2], days = rows[c][3];
  rows[a][1] = city.toLowerCase(); rows[b][2] = `“1,${number.slice(-3)}”`; rows[c][3] = `${days}0`; rows[d][4] = '';
  rows.splice(copy + 1, 0, [...rows[copy]]);
  const at = r => (r > copy ? r + 1 : r) + 1; // the copy moves the rows below it down by one, the heads by one more
  return { rows, faults: [
    { column: 0, title: 'An exact copy', text: `Row ${rows[copy][0]} is there twice. Remove one, unless repeats are expected.`, cells: HEADS.map((_, i) => [copy + 2, i]), right: HEADS.map(() => null) },
    { column: 1, title: 'Written differently', text: `“${city}” and “${city.toLowerCase()}” are counted separately. Choose one spelling.`, cells: [[at(a), 1]], right: [city] },
    { column: 2, title: 'A number stored as text', text: `“1,${number.slice(-3)}” has a comma, so the column can’t be added up.`, cells: [[at(b), 2]], right: [`1${number.slice(-3)}`] },
    { column: 3, title: 'An unusual value', text: `${days}0, while the others are between 24 and 26. Check for a typing mistake.`, cells: [[at(c), 3]], right: [days] },
    { column: 4, title: 'An empty cell', text: 'Fill it in at the source if you can, and take care with averages.', cells: [[at(d), 4]], right: [`${any(3, 5)}`] },
  ] };
}

export default {
  id: 'datacheckup', file: 'datacheckup.bin',
  shot: { pos: [-.30, 1.72, 7.5], look: [-.18, 1.52, 0], fov: 33.5, need: 6.4, mid: { pos: [.02, 1.72, 7.4], look: [.08, 1.70, 0], fov: 40, need: 6.5 }, tall: { pos: [1.2, 1.72, 7.4], look: [1.32, 1.62, 0], fov: 40, need: 4.3 } },
  build({ group, on, marks, studio }) {
    const board = new Group(); board.position.set(...marks.table); group.add(board);

    /* the tiles; everything that is written on them comes from one large sheet */
    const cells = Array.from({ length: ROWS * 5 }, (_, i) => { const r = Math.floor(i / 5), c = i % 5; return { r, c, text: r ? '' : HEADS[c], base: r ? c ? PLAIN : SIDE : HEAD, turn: -1, wait: 0, next: null, joy: 0, out: 0, fault: null, now: new Color() } });
    const sheet = Object.assign(document.createElement('canvas'), { width: W * DOTS, height: H * DOTS }), pen = sheet.getContext('2d'), print = new CanvasTexture(sheet); print.colorSpace = NoColorSpace; print.anisotropy = 4;
    const write = k => {
      const x = LEFT[k.c] * DOTS, y = k.r * DY * DOTS, w = WIDE[k.c] * DOTS, h = DY * DOTS, right = k.c > 1;
      pen.fillStyle = '#000'; pen.fillRect(x, y, w, h); pen.fillStyle = '#fff'; pen.font = `${k.r ? 560 : 700} ${k.r ? 50 : 46}px Hanken, sans-serif`; pen.textBaseline = 'middle'; pen.textAlign = right ? 'right' : 'left';
      pen.fillText(k.text ?? '', right ? x + w - 34 : x + 34, y + h * .53); print.needsUpdate = true;
    };
    const shape = new BoxGeometry(1, 1, 1), tint = new InstancedBufferAttribute(new Float32Array(cells.length * 3), 3), piece = new InstancedBufferAttribute(new Float32Array(cells.length * 4), 4), sizes = WIDE.map(w => new Vector3(w - .045, DY * .82, .05));
    cells.forEach((k, i) => piece.setXYZW(i, (LEFT[k.c] + .0225) / W, 1 - (k.r + .91) * DY / H, (WIDE[k.c] - .045) / W, DY * .82 / H));
    shape.setAttribute('tint', tint); shape.setAttribute('piece', piece);
    const tiles = new InstancedMesh(shape, new ShaderMaterial({
      uniforms: { on, print: { value: print } },
      vertexShader: `attribute vec3 tint; attribute vec4 piece; varying vec3 n, k; varying vec2 u; varying float front;
        void main() { n = mat3(instanceMatrix) * (normal / vec3(dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz), dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz), dot(instanceMatrix[2].xyz, instanceMatrix[2].xyz)));
          k = tint; u = piece.xy + uv * piece.zw; front = step(.5, normal.z); gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }`,
      fragmentShader: `${LIT} uniform sampler2D print; varying vec3 n, k; varying vec2 u; varying float front;
        void main() { vec3 m = normalize(n), ink = dot(k, vec3(.333)) > .5 ? vec3(.06, .11, .25) : vec3(.97); float key = max(0., dot(m, normalize(vec3(.42, .46, .78))));
          gl_FragColor = vec4(lit(mix(k, ink, texture2D(print, u).r * front) * (.50 + .10 * m.y + .52 * key)), 1.); }`,
    }), cells.length); tiles.frustumCulled = false; board.add(tiles);

    // the bar on its two rails, and its light on the table
    const bar = new Group(), arm = new Mesh(new BoxGeometry(.075, H + .34, .05), solid('#39404e', on)), strip = new Mesh(new BoxGeometry(.022, H + .06, .01), solid('#ffe9c4', on, { glow: 1 }));
    const shine = new Mesh(new PlaneGeometry(.95, H + .06), new ShaderMaterial({
      uniforms: { on }, vertexShader: 'varying float x; void main() { x = uv.x * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform float on; varying float x; void main() { float d = 1. - abs(x); gl_FragColor = vec4(vec3(1., .88, .66) * d * d * .26 * on, 1.); }', blending: AdditiveBlending, transparent: true, depthWrite: false,
    }));
    arm.position.set(0, H / 2, .185); strip.position.set(0, H / 2, .214); shine.position.set(0, H / 2, .125); bar.add(arm, strip, shine); board.add(bar);

    // the note hangs on two wires from the truss
    const note = new Group(), card = studio.board(1.56, .86, 1040), p = card.pen; card.mesh.material.uniforms.shine = on; note.add(card.mesh); group.add(note);
    for (const x of [-.6, .6]) { const wire = new Mesh(new CylinderGeometry(.005, .005, 1.6, 6), solid('#8d949f', on)); wire.position.set(x, 1.21, -.01); note.add(wire); const clip = new Mesh(new BoxGeometry(.07, .06, .03), solid('#222834', on)); clip.position.set(x, .42, .005); note.add(clip) }
    let said = '';
    const say = (title, text, count = '') => {
      if (said === title + text + count) return; said = title + text + count;
      p.fillStyle = '#eef2f8'; p.fillRect(0, 0, 1040, 573); p.fillStyle = count ? '#ffbb66' : '#9dbbe0'; p.fillRect(0, 0, 1040, 84); p.textBaseline = 'alphabetic'; p.fillStyle = '#14203f';
      p.font = '640 40px Hanken, sans-serif'; p.textAlign = 'center'; p.fillText(count, 520, 58); p.textAlign = 'left';
      let size = 96; do p.font = `${size -= 2}px Rozha, serif`; while (p.measureText(title).width > 930 && size > 40);
      p.fillText(title, 54, 218); p.font = '500 53px Hanken, sans-serif'; p.fillStyle = '#2b3a5c';
      let line = '', y = 308; for (const word of `${text} `.split(' ')) { if (word && p.measureText(line + word).width < 930) line += `${word} `; else { p.fillText(line, 54, y); y += 68; line = `${word} ` } }
      card.fresh();
    };

    const level = new Mesh(new CylinderGeometry(.052, .052, 1, 28).translate(0, .5, 0), solid('#7fe0b0', on)); level.position.set(...marks.tube); group.add(level);

    /* ---- what happens ---- read, stop at every mistake, rest, and a new table comes in */
    let faults = [], doing = 'read', x = -.05, hold = 1.2, full = 1, over = null, last = null;
    const change = (k, text, base, wait) => { k.next = { text, base }; k.wait = wait; k.turn = 0 };
    const fresh = first => {
      const t = table(); faults = t.faults; last = null;
      for (const f of faults) f.found = f.done = false;
      for (const k of cells) { k.fault = null; if (k.r) { const text = t.rows[k.r - 1][k.c], base = k.c ? PLAIN : SIDE; if (first) { k.text = text; write(k) } else change(k, text, base, k.c * .16 + k.r * .05) } }
      for (const f of faults) for (const [r, c] of f.cells) cells[r * 5 + c].fault = f;
    };
    const tell = f => say(f.title, f.text, f.done ? 'corrected' : `${faults.indexOf(f) + 1} of 5`);
    const status = () => {
      const open = faults.filter(f => f.found && !f.done).length;
      if (over?.fault?.found) tell(over.fault);
      else if (doing === 'rest') open ? say(`${open} ${open === 1 ? 'mistake' : 'mistakes'} found`, 'Nothing was changed. Correct them yourself: click a marked cell.', 'the result') : say('All in order', 'Now the averages can be trusted.');
      else if (last) tell(last);
      else say('It looks fine', 'Bad data hides well. The light bar reads every column.');
    };
    for (const k of cells) if (!k.r) write(k);
    fresh(true); status();

    return {
      fit(narrow, aspect) { note.visible = !(aspect > .5 && aspect < .62); if (narrow && aspect < .62) { note.position.set(1.13, 3.21, 1.72); note.scale.setScalar(1.2) } else { note.position.set(-1.50, 2.20, 1.32); note.scale.setScalar(1) } },
      point(px, py) {
        const q = studio.aim(group, px, py, marks.table[2]).sub(board.position), r = Math.floor((H - q.y) / DY), c = WIDE.findIndex((w, i) => q.x >= LEFT[i] && q.x < LEFT[i] + w);
        over = r > 0 && r < ROWS && c >= 0 ? cells[r * 5 + c] : null;
      },
      act() {
        const f = over?.fault; if (!f?.found || f.done) return;
        f.done = true; last = f; f.cells.forEach(([r, c], i) => { const k = cells[r * 5 + c]; change(k, f.right[i], f.right[i] === null ? GONE : c ? PLAIN : SIDE, i * .07) });
      },
      step(t, dt) {
        if (hold > 0) hold -= dt;
        else if (doing === 'read') {
          x += dt * .52;
          const f = faults.find(q => !q.found && x >= LEFT[q.column] + WIDE[q.column] * .5);
          if (f) { f.found = true; last = f; hold = 3.2 } else if (x > W + .05) { doing = 'rest'; hold = 6 }
        } else if (doing === 'rest') { doing = 'back'; fresh() } else { x -= dt * 1.5; if (x < -.05) { x = -.05; doing = 'read'; hold = 1.6 } }
        bar.position.x = x; status();

        const soft = 1 - Math.exp(-dt * 9);
        cells.forEach((k, i) => {
          let angle = 0;
          if (k.turn >= 0 && (k.wait -= dt) <= 0) {
            const was = k.turn; k.turn += dt / .5;
            if (was < .5 && k.turn >= .5) { k.text = k.next.text; k.base = k.next.base; k.joy = k.fault?.done && k.text !== null ? 1 : 0; write(k) }
            if (k.turn >= 1) k.turn = -1; else angle = (k.turn < .5 ? ease(k.turn * 2) : ease(k.turn * 2 - 1) - 1) * Math.PI / 2; // away, and in again from the other side
          }
          const open = k.fault?.found && !k.fault.done; k.joy = Math.max(0, k.joy - dt * .5);
          k.out += ((open ? .055 : k.text === null ? -.02 : 0) + (k === over ? .02 : 0) - k.out) * soft;
          k.now.lerp(open ? AMBER : k.base, soft); if (k.joy) k.now.lerp(MINT, Math.min(1, k.joy * 1.4) * .5);
          tiles.setMatrixAt(i, M.makeRotationX(-angle).scale(sizes[k.c]).setPosition(LEFT[k.c] + WIDE[k.c] / 2, H - (k.r + .5) * DY, .035 + k.out)); tint.setXYZ(i, k.now.r, k.now.g, k.now.b);
        });
        tiles.instanceMatrix.needsUpdate = tint.needsUpdate = true;
        full = mix(full, 1 - faults.filter(f => f.found && !f.done).length * .16, 1 - Math.exp(-dt * 2.5)); level.scale.y = full * (H - .06);
      },
    };
  },
};
const M = new Matrix4();
