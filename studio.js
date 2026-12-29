/* The film studio: one hall, seven sets standing in a circle, and a camera on rails in the middle.
   Scrolling the page drives the camera from set to set. The light of the sets was worked out beforehand (see the .bin files),
   so the browser only has to show it, and there is time left for the parts that move. */
import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, BufferGeometry, BufferAttribute, PlaneGeometry, CircleGeometry, Sphere, Frustum, Matrix4, ShaderMaterial,
  TextureLoader, CanvasTexture, Color, Vector2, Vector3, Raycaster, AdditiveBlending, DoubleSide, LinearSRGBColorSpace, NoColorSpace,
} from './three.js';

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const mix = (a, b, t) => a + (b - a) * t;
export const ease = t => t * t * t * (t * (t * 6 - 15) + 10);
export const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

const FAR = 13.2;                 // from the middle of the hall to the wall of every set
const HALL = '#04070e';

/* ---- materials ---- all colours are kept the way they look on the screen, nothing is converted */
export const LIT = `
  uniform float on;
  vec3 lit(vec3 c) { // a set without its lamps is dark and a little blue
    float grey = dot(c, vec3(.3, .55, .15));
    return mix(vec3(.30, .40, .62) * grey * .34, c, on);
  }`;
const UNPACK = 'uniform vec3 lo, size; vec3 place() { return lo + position * size; }';

function propsMaterial(on) {
  return new ShaderMaterial({
    uniforms: { on, lo: { value: new Vector3() }, size: { value: new Vector3() } },
    vertexShader: `${UNPACK} attribute vec3 light; varying vec3 c; void main() { c = light; gl_Position = projectionMatrix * modelViewMatrix * vec4(place(), 1.); }`,
    fragmentShader: `${LIT} varying vec3 c; void main() { gl_FragColor = vec4(lit(c), 1.); }`,
    side: DoubleSide,
  });
}
/* walls and floors: a picture of their light; a wall can carry paint and an extra lamp, a floor fades out at its edge */
function mapMaterial(on, map, fade) {
  return new ShaderMaterial({
    uniforms: { on, map: { value: map }, lo: { value: new Vector3() }, size: { value: new Vector3() }, paint: { value: null }, area: { value: [0, 0, 1, 1] }, coat: { value: new Color('#ffffff') }, dry: { value: 1 }, lamp: { value: new Vector3() } },
    vertexShader: `${UNPACK} attribute vec2 at; varying vec2 u; varying vec3 p; void main() { u = at; p = place(); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }`,
    fragmentShader: `${LIT} uniform sampler2D map, paint; uniform vec4 area; uniform vec3 coat, lamp; uniform float dry; varying vec2 u; varying vec3 p;
      float grain(vec2 v) { return fract(sin(dot(v, vec2(12.9898, 78.233))) * 43758.5453) - .5; }
      void main() {
        vec3 c = texture2D(map, u).rgb;
        #ifdef PAINT
          vec2 q = (p.xy - area.xy) / area.zw;
          float ink = q.x > 0. && q.x < 1. && q.y > 0. && q.y < 1. ? texture2D(paint, q).r : 0.;
          c += c * vec3(1., .94, .84) * lamp.z * smoothstep(1.5, .1, distance(p.xy, lamp.xy)); // a round lamp that somebody moves by hand
          c = mix(c, min(vec3(1.), c * 1.12 + .30) * coat, ink * dry);
        #endif
        #ifdef FADE
          vec2 e = min(u, 1. - u) * vec2(3.2, 3.6);
          c = lit(c) * smoothstep(0., 1., min(e.x, 1.)) * smoothstep(0., 1., min(e.y, 1.));
          gl_FragColor = vec4(c, 1.);
        #else
          gl_FragColor = vec4(lit(c) + grain(gl_FragCoord.xy) * .010, 1.); // a little grain, so that soft light shows no steps
        #endif
      }`,
    defines: fade ? { FADE: 1 } : {}, side: DoubleSide,
    ...(fade ? { blending: AdditiveBlending, transparent: true, depthWrite: false } : {}),
  });
}
/* moving things: a plain colour with a soft light from the front right, like the lamps of the sets */
export function solid(colour, on, { glow = 0, instanced = false } = {}) {
  return new ShaderMaterial({
    uniforms: { on, colour: { value: new Color().setStyle(colour, NoColorSpace) }, glow: { value: glow } },
    vertexShader: `varying vec3 n; varying vec3 k; varying float up; ${instanced ? 'attribute vec3 tint;' : ''}
      void main() { vec4 q = vec4(position, 1.); vec3 m = normal;
        ${instanced ? 'k = tint; q = instanceMatrix * q; m = mat3(instanceMatrix) * (normal / vec3(dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz), dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz), dot(instanceMatrix[2].xyz, instanceMatrix[2].xyz)));' : 'k = vec3(1.);'}
        n = normalize(m); up = q.y; gl_Position = projectionMatrix * modelViewMatrix * q; }`,
    fragmentShader: `${LIT} uniform vec3 colour; uniform float glow; varying vec3 n; varying vec3 k; varying float up;
      void main() { vec3 m = normalize(n); float key = max(0., dot(m, normalize(vec3(.42, .46, .78)))), sky = .5 + .5 * m.y;
        vec3 c = colour * k * (.40 + .20 * sky + .52 * key); gl_FragColor = vec4(mix(lit(c), min(vec3(1.), colour * k * 1.15), glow), 1.); }`,
  });
}

/* ---- loading a set ---- */
const pictures = new TextureLoader(), arriving = [];
export function picture(url) { let t; arriving.push(new Promise(done => { t = pictures.load(url, done, undefined, done) })); t.colorSpace = NoColorSpace; t.generateMipmaps = true; t.anisotropy = 4; return t }
async function unpack(url) {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
  const data = await new Response(answer.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const length = new DataView(data).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 4, length)));
  let at = 4 + length;
  const take = (Type, n) => { const a = new Type(data, at, n); at += Math.ceil(a.byteLength / 4) * 4; return a };
  const read = (part, Extra, width) => {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(take(Uint16Array, part.verts * 3), 3, true));
    g.setAttribute(width === 3 ? 'light' : 'at', new BufferAttribute(take(Extra, part.verts * width), width, true));
    g.setIndex(new BufferAttribute(take(part.verts > 65535 ? Uint32Array : Uint16Array, part.index), 1));
    const lo = new Vector3(...part.lo), size = new Vector3(...part.hi).sub(lo);
    g.boundingSphere = new Sphere(lo.clone().addScaledVector(size, .5), size.length() / 2);
    return { geometry: g, lo, size, ...part };
  };
  return { props: head.props && read(head.props, Uint8Array, 3), maps: head.maps.map(m => read(m, Uint16Array, 2)), marks: head.marks };
}

/* ---- the hall ---- */
export class Studio {
  constructor(canvas, sets) {
    this.canvas = canvas; this.scene = new Scene(); this.camera = new PerspectiveCamera(32, 1, .2, 120);
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = LinearSRGBColorSpace; this.renderer.setClearColor(new Color().setStyle(HALL, NoColorSpace), 1);
    this.sharp = Math.min(devicePixelRatio, 1.5); this.pointer = new Vector2(); this.sway = new Vector2(); this.ray = new Raycaster(); this.sight = new Frustum(); this.slow = 1 / 60; this.count = 0;
    this.at = 0; this.sets = {}; this.order = sets; this.picked = null;
    const ring = sets.filter(s => !s.middle).length;
    sets.forEach((s, i) => { // the hall itself stands in the middle, the others in a circle around it
      const group = new Group(), angle = s.middle ? 0 : -i / ring * Math.PI * 2;
      if (!s.middle) { group.rotation.y = angle; group.position.set(-Math.sin(angle) * FAR, 0, -Math.cos(angle) * FAR) }
      this.scene.add(group); group.updateMatrixWorld();
      const room = new Sphere(group.localToWorld(new Vector3(0, 1.6, 1.6)), 4.4); // the space that a set takes
      this.sets[s.id] = { ...s, index: i, angle, group, room, on: { value: 0 }, want: 0, live: null, state: 'waiting' };
    });
    const ground = new Mesh(new CircleGeometry(44, 48), new ShaderMaterial({
      vertexShader: 'varying vec2 p; void main() { p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying vec2 p; void main() { float r = length(p); vec3 c = mix(vec3(.030, .043, .075), vec3(.0157, .0275, .055), smoothstep(4., 30., r)); gl_FragColor = vec4(c, 1.); }',
    }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -.07; ground.renderOrder = -2; this.scene.add(ground);
  }
  /* get a set from the server and put it up */
  async raise(id) {
    const s = this.sets[id];
    if (s.state !== 'waiting') return s.ready;
    s.state = 'loading';
    return s.ready = (async () => {
      const { props, maps, marks } = await unpack(s.file), at = {};
      for (const m of maps) {
        const material = mapMaterial(s.on, picture(m.image), m.fade), mesh = new Mesh(m.geometry, material);
        material.uniforms.lo.value = m.lo; material.uniforms.size.value = m.size; mesh.renderOrder = m.fade ? -1 : 0; s.group.add(mesh); at[m.name] = mesh;
      }
      if (props) { const material = propsMaterial(s.on), mesh = new Mesh(props.geometry, material); material.uniforms.lo.value = props.lo; material.uniforms.size.value = props.size; s.group.add(mesh); at.props = mesh }
      s.live = await s.build?.({ group: s.group, on: s.on, marks, parts: at, studio: this }) || {};
      s.live.fit?.(this.narrow, this.camera.aspect);
      await Promise.all([...arriving.splice(0), this.renderer.compileAsync(s.group, this.camera, this.scene)]); // it only shows once it is complete
      s.state = 'up';
      return s;
    })();
  }
  /* where the pointer meets the plane z = depth of a set, in the measures of that set */
  aim(group, x, y, depth = 0) {
    this.ray.setFromCamera(new Vector2(x, y), this.camera);
    const from = group.worldToLocal(this.ray.ray.origin.clone()), to = group.worldToLocal(this.ray.ray.at(1, new Vector3())).sub(from);
    return from.addScaledVector(to, (depth - from.z) / to.z);
  }
  /* a canvas on a flat piece of the set; draw on it and call .fresh() */
  board(w, h, dots = 512) {
    const c = Object.assign(document.createElement('canvas'), { width: dots, height: Math.round(dots * h / w) }), t = new CanvasTexture(c); t.colorSpace = NoColorSpace;
    const mesh = new Mesh(new PlaneGeometry(w, h), new ShaderMaterial({
      uniforms: { map: { value: t }, shine: { value: 1 } }, vertexShader: 'varying vec2 u; void main() { u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform sampler2D map; uniform float shine; varying vec2 u; void main() { vec4 c = texture2D(map, u); if (c.a < .02) discard; gl_FragColor = vec4(c.rgb * shine, c.a); }', transparent: true,
    }));
    return { mesh, canvas: c, pen: c.getContext('2d'), fresh: () => t.needsUpdate = true };
  }
  /* a round soft light, for lamps and for the tip of the pen */
  glow(colour, size) {
    const mesh = new Mesh(new PlaneGeometry(size, size), new ShaderMaterial({
      uniforms: { colour: { value: new Color().setStyle(colour, NoColorSpace) }, power: { value: 1 } }, vertexShader: 'varying vec2 u; void main() { u = uv * 2. - 1.; vec4 q = modelViewMatrix * vec4(0., 0., 0., 1.); q.xy += position.xy; gl_Position = projectionMatrix * q; }',
      fragmentShader: 'uniform vec3 colour; uniform float power; varying vec2 u; void main() { float d = max(0., 1. - length(u)); gl_FragColor = vec4(colour * power * d * d * d, 1.); }',
      blending: AdditiveBlending, transparent: true, depthWrite: false,
    }));
    mesh.frustumCulled = false; return mesh;
  }

  /* ---- the camera ---- every stop is written in the measures of its set; between two stops the camera rides the circle */
  stops(list) {
    this.path = list.map(stop => {
      const { set, all, dim, pos, look, fov = 31, need = 0, tall, mid } = { ...this.sets[stop.set].shot, ...stop };
      return { set, all, dim, turn: this.sets[set].angle, wide: { pos, look, fov, need }, tall: { pos, look, fov, need, ...tall }, mid };
    });
    this.resize();
  }
  resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!w || !h) return;
    this.renderer.setPixelRatio(this.sharp); this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.narrow = w / h < .95;
    for (const s of Object.values(this.sets)) s.live?.fit?.(this.narrow, this.camera.aspect);
    this.legs = this.path?.map(s => { // on the circle: angle, distance from the middle, height
      const v = !this.narrow ? s.wide : this.camera.aspect > .62 && s.mid || s.tall, round = ([x, y, z]) => ({ a: s.turn - Math.atan(x / (FAR - z)), r: Math.sign(FAR - z) * Math.hypot(x, FAR - z), y }); // r below zero: on the other side of the middle
      const far = Math.hypot(v.pos[0] - v.look[0], v.pos[1] - v.look[1], v.pos[2] - v.look[2]) || 1, fov = Math.max(v.fov, Math.atan(v.need / 2 / far / this.camera.aspect) * 360 / Math.PI);
      return { pos: round(v.pos), look: round(v.look), fov: Math.min(fov, 78) };
    });
    if (this.legs) for (let i = 1; i < this.legs.length; i++) for (const k of ['pos', 'look']) { const was = this.legs[i - 1][k], now = this.legs[i][k]; while (now.a - was.a > Math.PI) now.a -= 2 * Math.PI; while (now.a - was.a < -Math.PI) now.a += 2 * Math.PI }
  }
  ride(p) {
    const i = clamp(Math.floor(p), 0, this.legs.length - 2), t = clamp(p - i, 0, 1), A = this.legs[i], B = this.legs[i + 1], out = Math.sin(t * Math.PI) * (this.path[i].set === this.path[i + 1].set ? 0 : .9);
    const go = (a, b, pull) => { const r = mix(a.r, b.r, t) - pull, q = mix(a.a, b.a, t); return new Vector3(-Math.sin(q) * r, mix(a.y, b.y, t), -Math.cos(q) * r) };
    const c = this.camera, side = this.narrow ? 0 : 1;
    this.sway.lerp(this.pointer, .045);
    c.position.copy(go(A.pos, B.pos, out)); const look = go(A.look, B.look, 0), across = new Vector3().subVectors(look, c.position).cross(c.up).normalize();
    c.position.addScaledVector(across, this.sway.x * .16 * side); c.position.y += -this.sway.y * .07 * side + Math.sin(t * Math.PI) * out * .12;
    c.lookAt(look); c.fov = mix(A.fov, B.fov, t);
    if (this.narrow) { const { clientWidth: w, clientHeight: h } = this.canvas; c.setViewOffset(w, h, 0, h * .13, w, h) } else c.clearViewOffset();
    c.updateProjectionMatrix();
  }
  /* which lamps are on: those of the set the camera is at, or those that a skill asked for */
  lamps(p, dt) {
    const { set: here, all, dim = 1 } = this.path[Math.round(p)];
    for (const s of Object.values(this.sets)) {
      s.want = s.middle ? 1 : this.picked ? (this.picked.includes(s.id) ? 1 : .05) : all ? dim : s.id === here ? dim : .10;
      if (!s.held) s.on.value += (s.want - s.on.value) * (1 - Math.exp(-dt * (s.want > s.on.value ? 5 : 3)));
      s.group.visible = s.state === 'up';
    }
  }
  frame(target, now) {
    const dt = Math.min(.05, (now - (this.then || now)) / 1000); this.then = now;
    if (Math.abs(target - this.at) > 2.5) { this.at = target; for (const s of Object.values(this.sets)) s.on.value = 0 } // a far jump is a cut: dark, then the lamps of the new set
    this.at += (target - this.at) * (1 - Math.exp(-dt * 7));
    if (Math.abs(target - this.at) < 1e-4) this.at = target;
    this.ride(this.at); this.lamps(this.at, dt);
    this.camera.updateMatrixWorld(); this.sight.setFromProjectionMatrix(new Matrix4().multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse));
    for (const s of Object.values(this.sets)) if (s.live?.step && s.on.value > .15 && this.sight.intersectsSphere(s.room)) s.live.step(now / 1000, dt, s.on.value); // what nobody sees stands still
    this.renderer.render(this.scene, this.camera);
    this.pace(dt);
  }
  /* a slow computer gets fewer dots instead of fewer pictures a second. If fewer dots do not help, something else is keeping the
     computer busy, and the sharp picture comes back; if nothing helps, it is too weak for the film */
  pace(dt) {
    this.slow += (dt - this.slow) * .04;
    if (++this.count < 80) return;
    const slow = this.slow, was = this.trial; this.trial = null;
    if (was && slow > was.slow * .88 && slow > 1 / 24) this.weak = true;
    else if (was && slow > was.slow * .88) { this.sharp = was.sharp; this.tried = true; this.count = 0; this.resize() }
    else if (slow > 1 / 42 && this.sharp > .75 && !this.tried) { this.trial = { slow, sharp: this.sharp }; this.sharp = Math.max(.75, this.sharp * .8); this.count = 0; this.resize() }
    else if (slow > 1 / 22 && this.count > 240) this.weak = true;
  }
}
