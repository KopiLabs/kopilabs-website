/* Kopi Labs: the 3D kopitiam.
   The room is ray-traced in Blender (kopitiam.py, kept in the design folder, not in this repo) into two pictures: before the bot is on, and after.
   Customers, messages and cups are live 3D on top. A hidden copy of the room (pieces.glb) lets them
   walk behind things and cast shadows on it.

   The story, 30 frames a second. One thing to read at a time:
     0 five customers, three messages to read, then wordless ones      165 the bot wakes up and replies to everyone
   290 bookings fill the shelf; one picks a taken slot and is moved   535 reminders go out, the boss drinks kopi */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const START = 0, END = 690;
const ON = 165, BOOK = 290, CLASH = 427, MOVE = 472, REMIND = 535, OUT = 655;
export const STEPS = [[ON, 'Too many messages?'], [405, 'The bot replies and books'], [REMIND, 'No double bookings'], [END + 1, 'Reminders go out. You relax.']];

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const VIEW = V(16, 13.5, 16).normalize(), RIGHT = V(1, 0, -1).normalize(), UP = VIEW.clone().cross(RIGHT).normalize();
const RECT = { u: .355, v: 1.93, w: 12.75, h: 10.8 };                    // the same view as the Blender camera
const at = (u, v, d = 14) => V().addScaledVector(RIGHT, u).addScaledVector(UP, v).addScaledVector(VIEW, d);   // a spot on the screen
const clamp = x => Math.min(1, Math.max(0, x)), tiny = x => Math.max(.0001, x);
const ease = x => { x = clamp(x); return x * x * (3 - 2 * x); };
const pop = x => { x = clamp(x); return x === 1 ? 1 : 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2; };
const span = (f, a, b, i = 12, o = 12) => pop((f - a) / i) * (1 - ease((f - b) / o));
const C = { ink: '#2A1A12', cream: '#FFFDF8', milk: '#F4E6CC', teal: '#1F7F78', blue: '#2AA5E0', red: '#D9472B', green: '#3E8E4E', yellow: '#FFCB45' };

/* ---------- cards, bubbles and badges ---------- */
function picture(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const flat = o => new THREE.MeshBasicMaterial({ toneMapped: false, ...o });
function outline(w, h, r) { const s = new THREE.Shape(), x = w / 2, y = h / 2; s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.absarc(x - r, -y + r, r, -Math.PI / 2, 0); s.lineTo(x, y - r); s.absarc(x - r, y - r, r, 0, Math.PI / 2); s.lineTo(-x + r, y); s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI); s.lineTo(-x, -y + r); s.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5); return s; }
const darker = c => new THREE.Color(c).multiplyScalar(.72);
function card(w, h, r, color, map, tail) {                               // front face, with a darker edge for depth
  const g = new THREE.Group(), shape = outline(w, h, r), shapes = [shape];
  if (tail) { const t = tail === 'right' ? -1 : 1, x = -t * (w / 2 - .3); shapes.push(new THREE.Shape([[x, -h / 2 + .04], [x + t * .34, -h / 2 + .04], [x - t * .02, -h / 2 - .22]].map(p => new THREE.Vector2(...p)))); }
  const geo = new THREE.ShapeGeometry(shapes, 10), edge = new THREE.Mesh(geo, flat({ color: darker(color), side: THREE.DoubleSide })), face = new THREE.Mesh(geo, flat({ color, side: THREE.DoubleSide }));
  edge.position.set(.035, -.06, -.02); g.add(edge, face);
  if (map) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), flat({ map, transparent: true })); m.position.z = .02; g.add(m); }
  return g;
}
const measure = document.createElement('canvas').getContext('2d');
function bubble(lines, bg, fg, tail = 'left', size = 52) {
  lines = [].concat(lines); measure.font = `600 ${size}px Geist, sans-serif`;
  const w = Math.max(...lines.map(l => measure.measureText(l).width)) / 128 + .62, h = .3 + lines.length * size / 108;
  return card(w, h, Math.min(.28, h / 2), bg, picture(Math.round(w * 128), Math.round(h * 128), (x, W, H) => {
    x.font = `600 ${size}px Geist, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = fg;
    lines.forEach((l, i) => x.fillText(l, W / 2, H / 2 + (i - (lines.length - 1) / 2) * size * 1.16 + 3));
  }), tail);
}
function badge(r, color, draw) {
  const g = new THREE.Group(), geo = new THREE.CircleGeometry(r, 32), e = new THREE.Mesh(geo, flat({ color: darker(color) })), m = new THREE.Mesh(geo, flat({ map: picture(128, 128, x => { x.fillStyle = color; x.fillRect(0, 0, 128, 128); draw(x); }) }));
  e.position.set(.02, -.035, -.01); g.add(e, m); return g;
}
const tick = x => { x.strokeStyle = '#fff'; x.lineWidth = 11; x.lineCap = x.lineJoin = 'round'; x.beginPath(); x.moveTo(42, 66); x.lineTo(57, 81); x.lineTo(87, 49); x.stroke(); };
const cross = x => { x.strokeStyle = '#fff'; x.lineWidth = 13; x.lineCap = 'round'; x.beginPath(); x.moveTo(45, 45); x.lineTo(83, 83); x.moveTo(83, 45); x.lineTo(45, 83); x.stroke(); };
const ring = x => { x.fillStyle = C.ink; x.beginPath(); x.moveTo(34, 84); x.quadraticCurveTo(44, 76, 44, 56); x.bezierCurveTo(44, 26, 84, 26, 84, 56); x.quadraticCurveTo(84, 76, 94, 84); x.closePath(); x.fill(); x.beginPath(); x.arc(64, 91, 9, 0, 7); x.fill(); };

/* ---------- people ---------- */
const PAINT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .75 });
function piece(geo, color, p = [0, 0, 0], s = [1, 1, 1], r = [0, 0, 0]) {
  let g = geo.index ? geo.toNonIndexed() : geo.clone(); g.deleteAttribute('uv');
  g.applyMatrix4(new THREE.Matrix4().compose(V(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), V(...s)));
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  return g.setAttribute('color', new THREE.BufferAttribute(a, 3));
}
const solid = list => { const m = new THREE.Mesh(mergeGeometries(list), PAINT); m.castShadow = m.receiveShadow = true; return m; };
const ball = new THREE.SphereGeometry(1, 24, 16), pill = (r, h) => new THREE.CapsuleGeometry(r, h, 6, 14), dome = a => new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI * a);
const arc = new THREE.TorusGeometry(.075, .017, 6, 12, Math.PI);
const torso = new THREE.LatheGeometry([[0, 0], [.24, 0], [.3, .05], [.31, .16], [.285, .42], [.24, .62], [.15, .73], [0, .76]].map(p => new THREE.Vector2(...p)), 28);
function person({ skin, shirt, legs = '#34405A', hair = C.ink, style = 'short', towel, apron }) {
  const g = new THREE.Group(), lift = .42, body = [piece(torso, shirt, [0, lift, 0])];
  for (const s of [-1, 1]) body.push(piece(pill(.115, .24), legs, [s * .145, .26, 0]), piece(ball, C.ink, [s * .145, .07, .05], [.13, .075, .19]));
  if (style === 'tudung') body.push(piece(new THREE.CylinderGeometry(.2, .35, .34, 24), hair, [0, lift + .64, .01]));
  if (towel) body.push(piece(new THREE.BoxGeometry(.15, .5, .05), '#FFFFFF', [.15, lift + .42, .27], [1, 1, 1], [-.14, 0, 0]), piece(new THREE.BoxGeometry(.155, .05, .055), C.red, [.15, lift + .23, .305], [1, 1, 1], [-.14, 0, 0]));
  if (apron) body.push(piece(new THREE.CylinderGeometry(.262, .325, .46, 20, 1, false, -.85, 1.7), apron, [0, lift + .28, .008]));
  g.add(solid(body));
  const head = new THREE.Group(); head.position.y = lift + 1.0; g.add(head);
  const h = [piece(ball, skin, [0, 0, 0], [.33, .335, .32])];
  if (style !== 'tudung') for (const s of [-1, 1]) h.push(piece(ball, skin, [s * .325, -.02, 0], [.055, .075, .05]));
  for (const s of [-1, 1]) h.push(piece(ball, C.ink, [s * .115, .02, .3], [.034, .045, .02]), piece(ball, '#EE8C73', [s * .195, -.075, .262], [.05, .032, .015]));
  const H = (geo, p, s, r) => h.push(piece(geo, hair, p, s, r));
  if (style === 'short') H(dome(.5), [0, .045, -.03], [.355, .34, .35], [-.28, 0, 0]);
  if (style === 'bun') H(dome(.52), [0, .045, -.03], [.36, .35, .35], [-.28, 0, 0]), H(ball, [0, .35, -.17], [.15, .14, .15]);
  if (style === 'bob') H(dome(.5), [0, .05, -.02], [.375, .35, .36], [-.22, 0, 0]), H(ball, [0, -.08, -.1], [.385, .34, .27]);
  if (style === 'curly') for (let i = 0; i < 15; i++) { const a = i * 2.4, t = .25 + .72 * (i / 15); H(ball, [Math.cos(a) * .33 * Math.sin(t * 1.5), .08 + .31 * Math.cos(t * 1.5), Math.sin(a) * .3 * Math.sin(t * 1.5) - .06], [.15, .14, .15]); }
  if (style === 'cap') H(dome(.5), [0, .12, -.02], [.365, .3, .355], [-.2, 0, 0]), H(ball, [0, .2, .32], [.24, .03, .16], [-.15, 0, 0]);
  if (style === 'uncle') for (const s of [-1, 1]) H(ball, [s * .25, .03, -.09], [.12, .17, .2]); if (style === 'uncle') H(ball, [0, .06, -.2], [.28, .2, .16]), H(ball, [-.1, .05 + .075, .315], [.05, .014, .015], [0, 0, .35]), H(ball, [.1, .05 + .075, .315], [.05, .014, .015], [0, 0, -.35]);
  if (style === 'tudung') H(ball, [0, .015, -.075], [.39, .395, .345]), H(new THREE.TorusGeometry(.295, .07, 10, 28), [0, -.01, .1], [1, 1.04, 1]);
  head.add(solid(h));
  const worry = solid([piece(ball, '#5A2018', [0, -.135, .288], [.045, .058, .02]), ...[-1, 1].map(s => piece(ball, C.ink, [s * .12, .115, .292], [.05, .013, .015], [0, 0, -s * .4]))]), smile = solid([piece(arc, C.ink, [0, -.1, .3], [1, 1, 1], [0, 0, Math.PI])]); head.add(worry, smile);
  const arm = s => { const a = new THREE.Group(); a.position.set(s * .26, lift + .6, 0); a.add(solid([piece(pill(.085, .12), shirt, [0, -.08, 0]), piece(pill(.066, .22), skin, [0, -.25, 0]), piece(ball, skin, [0, -.42, 0], [.085, .085, .085])])); g.add(a); return a; };
  return { g, head, left: arm(-1), right: arm(1), mood(happy) { smile.visible = happy; worry.visible = !happy; } };
}

export async function build(canvas, { light = false, base = 'kopitiam/' } = {}) {
  const pic = async n => { const t = await new THREE.TextureLoader().loadAsync(base + n); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; return t; };
  const [before, after, shell, gltf] = await Promise.all([pic('room-off.webp'), pic('room-on.webp'), fetch(base + 'room.bin').then(r => r.arrayBuffer()), new GLTFLoader().loadAsync(base + 'pieces.glb'), document.fonts.load('600 40px Geist')]);
  const R = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }), scene = new THREE.Scene();
  R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 200); cam.position.copy(VIEW).multiplyScalar(60); cam.up.copy(UP); cam.lookAt(0, 0, 0);
  const pm = new THREE.PMREMGenerator(R), env = pm.fromScene(new RoomEnvironment(), .04).texture;
  const sky = new THREE.HemisphereLight(0xffffff, 0xE8CDA8, 1), sun = new THREE.DirectionalLight(0xffe9cc, 1); sun.position.set(11, 15, 5); sun.castShadow = true; scene.add(sky, sun);
  sun.shadow.mapSize.setScalar(light ? 1024 : 2048); sun.shadow.radius = 4; sun.shadow.normalBias = .03; sun.shadow.bias = -.0004; Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 40 });

  // The two room pictures, then the invisible room that hides and catches shadows.
  const back = [before, after].map((map, i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(RECT.w, RECT.h), flat({ map, blending: THREE.CustomBlending, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor, depthTest: false, depthWrite: false })); m.position.copy(at(RECT.u, RECT.v, -40)); m.quaternion.copy(cam.quaternion); m.renderOrder = -10 + i; scene.add(m); return m; });
  const part = n => gltf.scene.getObjectByName(n), room = new THREE.BufferGeometry();
  { const [nv, ni] = new Uint32Array(shell, 0, 2), size = new Float32Array(shell, 8, 2), p = new Uint16Array(shell, 16, nv * 3), out = new Float32Array(nv * 3); p.forEach((v, i) => { out[i] = size[0] + v / 65535 * size[1]; });   // packed by kopitiam.py
    room.setAttribute('position', new THREE.BufferAttribute(out, 3)); room.setIndex(new THREE.BufferAttribute(new Uint16Array(shell, 16 + nv * 6 + (nv * 6) % 4, ni), 1)); }
  const mask = new THREE.Mesh(room, new THREE.MeshBasicMaterial({ colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 })); mask.renderOrder = -5; scene.add(mask);
  const catcher = new THREE.Mesh(room, new THREE.ShadowMaterial({ color: '#3A2012', opacity: .34 })); catcher.renderOrder = -4; catcher.receiveShadow = true; scene.add(catcher);
  const take = n => { const o = part(n).clone(true); o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.material.envMap = env; m.material.envMapIntensity = .7; if (m.material.metalness > .5) m.material.metalness = .8; } }); const g = new THREE.Group(); g.add(o); scene.add(g); return g; };
  const floating = (o, s = 1) => { const g = new THREE.Group(), inner = new THREE.Group(); inner.add(o); inner.scale.setScalar(s); g.add(inner); g.quaternion.copy(cam.quaternion); o.traverse(m => { m.renderOrder = 5; }); scene.add(g); return g; };

  // The machine's live parts: gears, face, steam and bell.
  const gears = [['GearA', -1.98, 1.35, -1.0, 1], ['GearB', -1.9, 2.22, -1.12, -1.45]].map(([n, x, y, z, k]) => { const g = take(n); g.position.set(x, y, z); g.rotation.y = -Math.PI / 4; return { o: g.children[0], k }; });
  const FACES = ['sleep', 'wake', 'happy'].map(k => picture(384, 256, (x, W, H) => {
    x.fillStyle = '#1B120D'; x.fillRect(0, 0, W, H); x.strokeStyle = x.fillStyle = k === 'sleep' ? '#6E655C' : '#8CF0DF'; x.lineWidth = 17; x.lineCap = 'round'; if (k !== 'sleep') x.shadowColor = '#46D9C4', x.shadowBlur = 22;
    for (const s of [-1, 1]) { const e = W / 2 + s * 84; x.beginPath(); if (k === 'sleep') { x.moveTo(e - 26, 112); x.lineTo(e + 26, 112); x.stroke(); } else if (k === 'wake') { x.ellipse(e, 104, 20, 30, 0, 0, 7); x.fill(); } else { x.arc(e, 120, 30, Math.PI * 1.1, Math.PI * 1.9); x.stroke(); } }
    x.beginPath(); if (k === 'sleep') { x.moveTo(W / 2 - 18, 182); x.lineTo(W / 2 + 18, 182); } else x.arc(W / 2, 150, 42, .25, Math.PI - .25); x.stroke();
  }));
  const face = new THREE.Mesh(new THREE.PlaneGeometry(1.2, .78), flat({ map: FACES[0] })); face.position.set(-1 + .693 + .125, 1.78, -1.55 + .693 + .125); face.rotation.y = Math.PI / 4; scene.add(face);
  const puffs = [0, 1, 2, 3, 4].map(() => { const m = new THREE.Mesh(ball, flat({ color: '#fff', transparent: true, depthWrite: false })); m.renderOrder = 4; scene.add(m); return m; });
  const bell = take('Bell'); bell.position.set(3.75, 4.2, -2.2);
  const confetti = Array.from({ length: 14 }, (_, i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(.13, .2), flat({ color: [C.red, C.yellow, '#46BDB0', C.milk][i % 4], side: THREE.DoubleSide })); m.renderOrder = 6; scene.add(m); return m; });

  // The boss, and seven customers along the front.
  const boss = person({ skin: '#DBA277', shirt: '#FFFFFF', legs: '#4A4F5E', hair: '#9A948D', style: 'uncle', towel: true }); boss.g.position.set(-3.0, 0, -.15); boss.g.rotation.y = .8; boss.g.scale.setScalar(1.22); scene.add(boss.g);
  const sweat = [-1, 1].map(s => { const m = new THREE.Mesh(ball, flat({ color: '#6CC7EE' })); m.scale.set(.045, .07, .03); boss.head.add(m); return { m, s }; });
  const mug = take('Cup'); scene.remove(mug); mug.position.set(0, -.5, .06); mug.rotation.x = 1.9; mug.scale.setScalar(.75); boss.right.add(mug);
  const cast = [
    { x: -3.2, z: 2.4, r: .6, skin: '#F0C6A0', shirt: '#E9A13B', style: 'bun', legs: '#2F5D8A' }, { x: -1.6, z: 2.5, r: .95, skin: '#8F5B3C', shirt: '#4C7FB8', style: 'short' },
    { x: 0, z: 2.5, r: .65, skin: '#D9A27A', shirt: '#B85C8E', hair: '#7B4B94', style: 'tudung', legs: '#5B3A6E' }, { x: 1.6, z: 2.5, r: .95, skin: '#F2CBA8', shirt: '#5FA46A', hair: C.red, style: 'cap' },
    { x: 3.2, z: 2.4, r: .6, skin: '#EBBB92', shirt: '#2F8F8A', hair: '#B9B2AA', style: 'bob' }].map((o, i) => {
    const p = person(o); p.g.position.set(o.x, 0, o.z); p.g.rotation.y = o.r; scene.add(p.g);
    p.right.add(solid([piece(new THREE.BoxGeometry(.17, .3, .035), C.ink, [0, -.47, .1], [1, 1, 1], [1.2, 0, 0])]));
    const head = V(o.x, 2.05, o.z), u = head.dot(RIGHT), v = head.dot(UP);
    return { ...p, ...o, i, u, v, inn: 4 + [0, 2, 1, 4, 3][i] * 14,
      done: floating(badge(.27, C.green, tick)), bell: floating(badge(.27, C.yellow, ring)), orb: floating(badge(.15, '#46BDB0', () => {})) };
  });

  // Three messages to read, one after another. Then a few wordless ones: it looks like too much, with nothing more to read.
  const pile = [['Got slot?', 0, -4.1, 5.4], ['How much?', 2, -.55, 5.4], ['Can change time?', 1, -3.2, 4.15]].map(([t, who, u, v], i) => ({ g: floating(bubble(t, [C.blue, C.yellow][(i + (i >> 1)) % 2], (i + (i >> 1)) % 2 ? C.ink : '#fff', i % 2 ? 'right' : 'left', 60), light ? 1.12 : .95), from: cast[who], u, v, d: 15, inn: 22 + i * 30 }));
  [[-2.4, 6.4], [1.75, 5.25], [.35, 4.2], [-5.0, 3.15], [1.35, 3.4]].forEach(([u, v], i) => pile.push({ g: floating(bubble('• • •', '#FFFDF8', '#B7A796', i % 2 ? 'right' : 'left', 44), .62), from: cast[i * 2 % 5], u, v, d: 13, inn: 104 + i * 8 }));
  pile.forEach((b, i) => { b.i = i; });
  const counts = ['5', '18', '42', '76', '99+'].map(n => { const b = floating(bubble(n, C.red, '#fff', null, 62), .95); b.position.copy(at(-.62, 2.42, 15)); return b; });
  const desk = new THREE.Group(); desk.position.set(-2.0, 1.04, .85); desk.add(solid([piece(new THREE.BoxGeometry(.34, .05, .6), C.ink), piece(new THREE.BoxGeometry(.29, .02, .53), '#6CC7EE', [0, .022, 0])])); desk.rotation.y = .5; scene.add(desk);
  const notes = [[-2.55, .45], [-2.75, .95], [-2.3, 1.25], [-1.75, 1.2], [-1.55, .75], [-1.9, .35]].map(([x, z], i) => { const m = solid([piece(new THREE.BoxGeometry(.28, .02, .28), [C.yellow, '#FFE08A', '#F7B7A3'][i % 3])]); m.position.set(x, 1.04, z); m.rotation.y = i * 1.3; scene.add(m); return m; });

  const greet = floating(bubble('Hi! Pick a time', C.teal, '#fff', 'right', 62), light ? 1.28 : 1.12); greet.position.copy(at(-2.85, 5.0, 15));
  const remind = floating(bubble(['Reminder:', 'see you tomorrow!'], C.teal, '#fff', 'right', 58), light ? 1.14 : 1.02); remind.position.copy(at(-2.95, 4.75, 15));
  const slot = (day, row) => V(2.5 + (day - 1) * .96, .43 + (2 - row) * .84, -2.12);
  const cups = [[0, 0], [1, 1], [2, 0], [2, 2], [2, 1]].map((s, i) => ({ g: take('Cup'), ok: floating(badge(.13, C.green, tick)), home: slot(...s), t: i < 4 ? BOOK + i * 16 : CLASH - 62 }));
  const late = cups[4], busySlot = slot(1, 1).addScaledVector(RIGHT, -.34).addScaledVector(UP, -.04).addScaledVector(VIEW, 1.2);   // squeezing in beside the cup already there
  const glow = [[1, C.red], [2, '#37B45C']].map(([d, color]) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(.87, .76), flat({ color, transparent: true, depthWrite: false })); m.position.copy(slot(d, 1)).add(V(0, .39, .16)); m.renderOrder = 3; scene.add(m); return m; });
  const no = floating(badge(.3, C.red, cross)), taken = floating(bubble('Taken', C.red, '#fff', 'left', 60), .95), booked = floating(bubble('Booked', C.green, '#fff', 'left', 60), .95);
  // Progress: a teal line along the two front edges of the floor, left to right. Four parts, one for each step of the story.
  R.localClippingEnabled = true;
  const W = 3.9, D = 3.22, TH = .24, Y = -.35, bars = [[-4.05, 0], [.15, 0], [3.08, 1], [-.46, 1]].map(([from, side], i) => {
    const len = side ? D : W, dir = side ? V(0, 0, -1) : V(1, 0, 0), start = side ? V(4.215, Y, from) : V(from, Y, 3.215), shape = new THREE.ShapeGeometry(outline(len, TH, TH / 2), 8), clip = new THREE.Plane(dir.clone().negate(), 0);
    const [, fill] = [flat({ color: '#2A1A12', transparent: true, opacity: .45 }), flat({ color: '#3DBDB1', transparent: true, clippingPlanes: [clip] })].map((m, k) => { const o = new THREE.Mesh(shape, m); o.position.copy(start).addScaledVector(dir, len / 2).addScaledVector(VIEW, .01 + k * .02); o.rotation.y = side ? Math.PI / 2 : 0; o.renderOrder = 2 + k; scene.add(o); return o; });
    return { fill, begin: i ? STEPS[i - 1][0] : START, end: i < 3 ? STEPS[i][0] : END - 30, set(p) { clip.constant = start.clone().addScaledVector(dir, len * p).dot(dir); fill.visible = p > 0; } };
  });
  scene.traverse(o => { o.frustumCulled = false; });

  const HOP = at(.39, 4.55, 14), tmp = V();
  return { canvas, R, scene,
    size(w, h, ratio) {
      R.setPixelRatio(ratio); R.setSize(w, h, false); const a = w / h, half = Math.max(RECT.h / 2, RECT.w / 2 / a);
      Object.assign(cam, { left: RECT.u - half * a, right: RECT.u + half * a, top: RECT.v + half, bottom: RECT.v - half }); cam.updateProjectionMatrix();
    },
    draw(f, full) {                                                        // full: show the progress line complete, for the still picture
      f = Math.min(f, END); const t = f / 30, on = ease((f - ON) / 14) * (1 - ease((f - END + 20) / 20)), panic = clamp((f - 25) / 50) * (1 - ease((f - 200) / 25)), calm = ease((f - REMIND) / 25) * (1 - ease((f - END + 20) / 18));
      back[1].material.opacity = on; back[1].visible = on > 0; sky.intensity = 1.35 + .75 * on; sun.intensity = 1.1 + 1.5 * on;
      // machine
      const busy = clamp((f - 170) / 20) * (1 - ease((f - 520) / 30));
      gears.forEach(g => { g.o.rotation.x = g.k * (Math.max(0, Math.min(f, 535) - 170) * .075); });
      const blink = f % 74 < 4; face.material.map = FACES[on < .5 ? 0 : (f > 215 && f < 305) || f > MOVE + 24 ? 2 : blink ? 0 : 1];
      puffs.forEach((p, i) => { const q = (t * .55 + i / 5) % 1; p.visible = busy > .02; p.position.set(.25 + Math.sin(q * 5 + i) * .12, 4.0 + q * 1.15, -1.85); p.scale.setScalar(tiny((.09 + q * .2) * busy)); p.material.opacity = .75 * (1 - q); });
      confetti.forEach((m, i) => { const q = (f - ON - 4) / 42, a = i * 2.4, s = 1.3 + (i % 5) * .38; m.visible = q > 0 && q < 1; m.position.copy(at(.39 + Math.cos(a) * s * ease(q * 1.6), 4.4 + Math.abs(Math.sin(a)) * s * 1.1 * Math.sin(q * 2.6) - q * q * 1.6, 16)); m.rotation.set(q * 9 + i, q * 7, i); m.scale.setScalar(tiny(1 - q * q)); });
      // boss: hands on head, then kopi
      const shake = Math.sin(f * .9) * panic;
      boss.g.position.y = Math.abs(Math.sin(f * .3)) * .05 * panic; boss.head.rotation.y = shake * .3; boss.head.rotation.x = -.06 * calm - .22 * calm * Math.max(0, Math.sin((f - 560) * .09));
      const up = panic, sip = calm * (.5 + .5 * ease(Math.sin((f - 560) * .09) + .5));
      boss.left.rotation.set(-.25, 0, -2.55 * up - .12); boss.right.rotation.set(-.25 * (1 - calm) - 2.05 * sip, 0, 2.55 * up + .12 - .5 * sip); boss.mood(panic < .3);
      mug.visible = calm > .05; mug.scale.setScalar(tiny(.75 * calm)); mug.rotation.x = -boss.right.rotation.x;
      sweat.forEach(({ m, s }, i) => { const q = (t * 1.5 + i * .5) % 1; m.visible = panic > .3; m.position.set(s * (.36 + q * .16), .2 - q * .28 + q * .2, .12); });
      desk.rotation.z = Math.sin(f * 2.2) * .05 * panic; desk.position.y = 1.05 + Math.abs(Math.sin(f * 1.1)) * .03 * panic;
      notes.forEach((m, i) => { const a = 40 + i * 15, o = ease((f - 183 - i * 5) / 24); m.visible = f > a && o < 1; m.position.y = 1.045 + (1 - ease((f - a) / 9)) * 1.4 + o * 2.6; m.scale.setScalar(tiny(1 - o)); });
      counts.forEach((b, i) => { const a = 40 + i * 22; b.visible = f >= a && f < (i === 4 ? 215 : a + 22); b.scale.setScalar(tiny(pop((f - a) / 8) * (1 - ease((f - 201) / 12)) * (1 + (i === 4 ? .06 * Math.sin(f * .6) : 0)))); });
      // messages: from a customer to the pile, then into the machine
      pile.forEach(b => {
        const a = ease((f - b.inn) / 18), o = ease((f - 178 - b.i * 2) / 30), d = b.d + b.i * .05;
        b.g.visible = f >= b.inn && o < 1; tmp.copy(at(b.u, b.v, d)); b.g.position.copy(at(b.from.u, b.from.v + .3, d)).lerp(tmp, a).addScaledVector(UP, Math.sin(a * Math.PI) * .5).lerp(HOP, o).addScaledVector(UP, Math.sin(o * Math.PI) * 1.0);
        b.g.children[0].rotation.z = Math.sin(f * .35 + b.i * 2) * .05 * panic - o * 2.2; b.g.scale.setScalar(tiny(pop((f - b.inn) / 12) * (1 - .92 * o)));
      });
      greet.visible = f > 215 && f < 306; greet.scale.setScalar(tiny(span(f, 215, 293)));
      remind.visible = f > REMIND + 4 && f < OUT + 10; remind.scale.setScalar(tiny(span(f, REMIND + 4, OUT - 5)));
      bell.visible = f > REMIND - 4 && f < OUT + 7; bell.scale.setScalar(tiny(span(f, REMIND - 4, OUT - 5) * 1.15)); bell.rotation.z = Math.sin(f * .75) * .38 * (1 - ease((f - REMIND - 55) / 30));
      // customers
      cast.forEach((c, i) => {
        const a = pop((f - c.inn) / 13), o = ease((f - OUT - i * 3) / 13), got = 236 + i * 9, happy = f > got, cheer = span(f, got, got + 22, 6, 10), rang = REMIND + 14 + i * 9, wave = span(f, rang, OUT - 9, 8, 10);
        c.g.visible = f >= c.inn && o < 1; c.g.scale.setScalar(tiny(a * (1 - o))); c.mood(happy);
        c.g.position.y = (1 - ease((f - c.inn) / 10)) * .9 + Math.abs(Math.sin((f + i * 9) * .26)) * (.06 * (1 - ease((f - got) / 10)) + .2 * cheer);
        c.head.rotation.set(happy ? 0 : .12, 0, Math.sin(t * 3 + i) * .06); c.g.rotation.y = c.r + Math.sin(t * 1.3 + i * 2) * .07;
        c.right.rotation.set(-1.15, 0, -.25); c.left.rotation.set(-.3 - 2.5 * Math.max(cheer, wave * (i % 2 ? 1 : .0)) - (happy ? 0 : .75 + Math.sin(f * .8 + i) * .12), 0, -.15 + Math.sin(f * .45 + i) * .25 * wave);
        const top = c.v + .12;
        const fly = ease((f - got + 20) / 20); c.orb.visible = f > got - 20 && f < got + 1; c.orb.position.copy(at(.5, 3.2, 15)).lerp(at(c.u, top, 15), fly).addScaledVector(UP, Math.sin(fly * Math.PI) * .9);
        c.done.visible = happy && f < BOOK + 14 + i * 3; c.done.position.copy(at(c.u, top + .2, 13)); c.done.scale.setScalar(tiny(pop((f - got) / 10) * (1 - ease((f - BOOK - 2 - i * 3) / 10))));
        c.bell.visible = f >= rang && f < OUT + 7; c.bell.position.copy(at(c.u, top + .2, 13)); c.bell.children[0].rotation.z = Math.sin(f * .8) * .3 * (1 - ease((f - rang - 22) / 12)); c.bell.scale.setScalar(tiny(wave));
      });
      // bookings: along the belt, then up to an empty place on the shelf
      cups.forEach((c, i) => {
        const b = clamp((f - c.t) / 40), h = ease((f - c.t - 40) / 22), last = c === late, m = last ? ease((f - MOVE) / 22) : 0, landed = last ? MOVE + 22 : c.t + 62, o = ease((f - OUT - 1 - i * 3) / 10);
        c.g.visible = f >= c.t && o < 1; c.g.position.set(.75 + 2.3 * b, .725, .15).lerp(last ? busySlot : c.home, h); c.g.position.y += Math.sin(h * Math.PI) * .9;
        if (last) { c.g.position.lerp(c.home, m); c.g.position.z += Math.sin(m * Math.PI) * .5; c.g.position.addScaledVector(RIGHT, Math.sin((f - CLASH) * 1.1) * .09 * (f > CLASH ? 1 - ease((f - CLASH) / 18) : 0)); }
        c.g.scale.setScalar(tiny(pop((f - c.t) / 8) * (1 - o) * .94)); c.g.rotation.y = .5;
        c.ok.visible = f > landed && o < 1; c.ok.position.copy(c.g.position).addScaledVector(UP, .4).addScaledVector(RIGHT, .2).addScaledVector(VIEW, 1.3); c.ok.scale.setScalar(tiny(pop((f - landed) / 8) * (1 - o) * (last ? 1 + .8 * span(f, landed, landed + 14, 5, 12) : 1)));
      });
      const x = span(f, CLASH + 2, MOVE - 4, 8, 8), y = span(f, MOVE + 24, REMIND - 8, 8, 8);
      no.visible = taken.visible = x > .01 && f > CLASH + 2; glow[0].visible = no.visible; glow[0].material.opacity = .6 * clamp(x); const g2 = span(f, MOVE - 4, MOVE + 40, 8, 14); glow[1].visible = g2 > .01 && f > MOVE - 4; glow[1].material.opacity = .55 * clamp(g2);
      no.position.copy(slot(1, 1)).addScaledVector(UP, .86).addScaledVector(VIEW, 6); no.scale.setScalar(tiny(x)); taken.position.copy(at(5.35, 1.95, 15)); taken.scale.setScalar(tiny(x));
      booked.visible = y > .01 && f > MOVE + 24; booked.position.copy(at(5.6, 1.6, 15)); booked.scale.setScalar(tiny(y));
      bars.forEach(b => { b.set(full ? 1 : clamp((f - b.begin) / (b.end - b.begin))); b.fill.material.opacity = 1 - ease((f - END + 16) / 14); });
      R.render(scene, cam);
    } };
}
